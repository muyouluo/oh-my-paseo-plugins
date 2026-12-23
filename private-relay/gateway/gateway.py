"""Invitation-only access to the existing Paseo v2 relay. Local admin CLI, no public admin API."""
import argparse
import asyncio
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
from collections import Counter, defaultdict
from pathlib import Path

SID = r"srv_[A-Za-z0-9_-]{12}"
ROUTE = re.compile(r"/ws\?serverId=(" + SID + r")&role=(client|server)&v=2(&connectionId=[A-Za-z0-9_-]{1,128})?")
CODE = r"omp_[A-Za-z0-9_-]{32}"
KEY = r"[A-Za-z0-9_-]{43}"
BASE = "/omp-relay/v1/"


def digest(text):
    return hashlib.sha256(text.encode("ascii")).hexdigest()


def open_db(folder):
    os.umask(0o077)
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    db = sqlite3.connect(folder / "members.db", isolation_level=None, timeout=3)
    db.row_factory = sqlite3.Row
    db.execute("""CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY, label TEXT NOT NULL, invite TEXT UNIQUE, expires INTEGER NOT NULL,
      host TEXT UNIQUE, credential TEXT, revoked INTEGER NOT NULL DEFAULT 0,
      kib INTEGER NOT NULL, sent INTEGER NOT NULL DEFAULT 0, received INTEGER NOT NULL DEFAULT 0)""")
    return db


def manage(db, args):
    if args.action == "list":
        now = time.time()
        return [dict(id=r["id"], label=r["label"], state=(
            "revoked" if r["revoked"] else "bound" if r["host"] else
            "expired" if now >= r["expires"] else "pending"),
            host=r["host"][-4:] if r["host"] else None, expires=r["expires"],
            kib=r["kib"], sent=r["sent"], received=r["received"])
            for r in db.execute("SELECT * FROM members ORDER BY id")]
    if args.action == "issue":
        code = None
        hashed = args.hash
        if not hashed:
            code = "omp_" + secrets.token_urlsafe(24)
            hashed = digest(code)
        if not re.fullmatch("[0-9a-f]{64}", hashed) or not re.fullmatch(r"[\w .-]{1,48}", args.label):
            raise ValueError("Invalid label or invite hash")
        expires = int(time.time()) + args.hours * 3600
        row = db.execute("INSERT INTO members(label,invite,expires,kib) VALUES(?,?,?,?)",
                         (args.label, hashed, expires, args.kib))
        return dict(id=row.lastrowid, expires=expires, **({"code": code} if code else {}))
    if args.action == "limit":
        result = db.execute("UPDATE members SET kib=? WHERE id=? AND revoked=0", (args.kib, args.id))
    else:
        result = db.execute("""UPDATE members SET revoked=1, credential=NULL,
                             invite=NULL, host=NULL WHERE id=? AND revoked=0""", (args.id,))
    if not result.rowcount:
        raise ValueError("Unknown or already revoked member")
    return dict(id=args.id, result=args.action)


class MemberGateway:
    def __init__(self, db, owner, upstream_port=4318):
        if not re.fullmatch(SID, owner):
            raise ValueError("Owner identity required")
        self.db, self.owner, self.port = db, owner, upstream_port
        self.writers = defaultdict(set)
        self.usage = defaultdict(Counter)
        self.limits = {}
        self.next_send = {}

    def enroll(self, payload, activate):
        if not isinstance(payload, dict):
            return False
        sid, key, code = (payload.get(k) for k in ("serverId", "key", "code"))
        if not isinstance(sid, str) or not re.fullmatch(SID, sid) or sid == self.owner:
            return False
        if not isinstance(key, str) or not re.fullmatch(KEY, key):
            return False
        # A dropped response can be retried by the same device, never by reusing the code.
        existing = self.db.execute("SELECT credential FROM members WHERE host=? AND revoked=0", (sid,)).fetchone()
        if existing:
            return hmac.compare_digest(existing["credential"], digest(key))
        if not isinstance(code, str) or not re.fullmatch(CODE, code):
            return False
        args = (digest(code), int(time.time()))
        where = " WHERE invite=? AND expires>? AND host IS NULL AND revoked=0"
        if not activate:
            return bool(self.db.execute("SELECT id FROM members" + where, args).fetchone())
        try:
            return self.db.execute("UPDATE members SET host=?,credential=?,invite=NULL" + where,
                                   (sid, digest(key), *args)).rowcount == 1
        except sqlite3.IntegrityError:
            return False

    def route(self, path, authorization):
        match = ROUTE.fullmatch(path)
        if not match:
            return None
        sid, role, data = match.groups()
        if sid == self.owner or (role == "client" and data):
            return None
        row = self.db.execute("SELECT * FROM members WHERE host=? AND revoked=0", (sid,)).fetchone()
        if row is None:
            return None
        if role == "server":
            if not re.fullmatch("Bearer " + KEY, authorization):
                return None
            if not hmac.compare_digest(row["credential"], digest(authorization[7:])):
                return None
        return row, role

    def flush(self):
        for member, traffic in list(self.usage.items()):
            self.db.execute("UPDATE members SET sent=sent+?, received=received+? WHERE id=?",
                            (traffic["server"], traffic["client"], member))
            del self.usage[member]
        for member, sockets in list(self.writers.items()):
            row = self.db.execute("SELECT kib FROM members WHERE id=? AND revoked=0", (member,)).fetchone()
            if not row:
                for sock in tuple(sockets):
                    sock.close()
            else:
                self.limits[member] = row["kib"]
            if not sockets:
                del self.writers[member]
                self.next_send.pop(member, None)
                self.limits.pop(member, None)

    async def monitor(self):
        while True:
            await asyncio.sleep(1)
            try:
                self.flush()
            except sqlite3.Error:
                # Fail closed if revocation state is unavailable.
                for group in list(self.writers.values()):
                    for sock in tuple(group):
                        sock.close()

    async def pipe(self, source, target, member, role=None):
        while not target.is_closing():
            block = await asyncio.wait_for(source.read(8192), 150)
            if not block:
                return
            if role:
                # Charge each frame once at ingress. All sockets for the host share one budget.
                rate = self.limits[member] * 1024
                start = max(time.monotonic(), self.next_send.get(member, 0))
                done = start + len(block) / rate
                self.next_send[member] = done
                await asyncio.sleep(max(0, done - time.monotonic()))
                if target.is_closing():
                    return
                self.usage[member][role] += len(block)
            target.write(block)
            await asyncio.wait_for(target.drain(), 30)

    async def serve(self, reader, writer):
        upstream = member = None
        tasks = []
        def reply(code):
            body = b'{"ok":true}' if code == 200 else b'{"ok":false}'
            reason = "OK" if code == 200 else "Forbidden"
            writer.write((f"HTTP/1.1 {code} {reason}\r\nContent-Length: {len(body)}\r\n"
                          "Content-Type: application/json\r\nCache-Control: no-store\r\n"
                          "Connection: close\r\n\r\n").encode() + body)
        try:
            raw = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 8)
            lines = raw.decode("ascii").split("\r\n")
            method, path, version = lines[0].split(" ")
            headers = {}
            for line in lines[1:-2]:
                k, value = line.split(":", 1)
                k = k.lower()
                if k in headers:
                    return reply(403)
                headers[k] = value.strip()
            if version != "HTTP/1.1" or "transfer-encoding" in headers:
                return reply(403)
            if method == "POST" and path in (BASE+"check", BASE+"activate"):
                length = int(headers.get("content-length", "0"))
                if not 0 < length <= 512 or headers.get("content-type") != "application/json":
                    return reply(403)
                data = await asyncio.wait_for(reader.readexactly(length), 5)
                return reply(200 if self.enroll(json.loads(data), path == BASE+"activate") else 403)
            if method != "GET" or headers.get("upgrade", "").lower() != "websocket":
                return reply(403)
            key = headers.get("sec-websocket-key", "")
            if not re.fullmatch("[a-zA-Z0-9+/]{22}==", key) or headers.get("sec-websocket-version") != "13":
                return reply(403)
            route = self.route(path, headers.get("authorization", ""))
            if not route:
                return reply(403)
            row, role = route
            member = row["id"]
            if len(self.writers[member]) >= 48:
                return reply(403)
            self.writers[member].add(writer)
            self.limits[member] = row["kib"]
            back, upstream = await asyncio.wait_for(asyncio.open_connection("127.0.0.1", self.port), 4)
            self.writers[member].add(upstream)
            # Only a validated v2 route and fresh WebSocket headers reach the relay.
            upstream.write((f"GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\n"
                            "Connection: Upgrade\r\nUpgrade: websocket\r\n"
                            f"Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: {key}\r\n\r\n").encode())
            tasks = [asyncio.create_task(self.pipe(reader, upstream, member, role)),
                     asyncio.create_task(self.pipe(back, writer, member))]
            await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        except (TimeoutError, asyncio.TimeoutError, asyncio.IncompleteReadError,
                asyncio.LimitOverrunError, OSError, ValueError, sqlite3.Error):
            pass
        finally:
            for task in tasks:
                task.cancel()
            for sock in (writer, upstream):
                if sock:
                    sock.close()
                    if member:
                        self.writers[member].discard(sock)
            await asyncio.gather(*tasks, return_exceptions=True)

    async def run(self):
        server = await asyncio.start_server(self.serve, "127.0.0.1", 4319, limit=16384)
        async with server:
            await asyncio.gather(server.serve_forever(), self.monitor())


def bounded(maximum):
    def parse(value):
        num = int(value)
        if not 16 <= num <= maximum:
            raise argparse.ArgumentTypeError(f"Expected 16 to {maximum} KiB/s")
        return num
    return parse


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dir", type=Path, default=Path("/var/lib/omp-relay"))
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("serve")
    sub.add_parser("list")
    issue = sub.add_parser("issue")
    issue.add_argument("label")
    issue.add_argument("--hash")
    issue.add_argument("--hours", type=int, choices=range(1,169), default=24, metavar="1..168")
    issue.add_argument("--kib", type=bounded(102400), default=1024)
    limit = sub.add_parser("limit")
    limit.add_argument("id", type=int)
    limit.add_argument("kib", type=bounded(102400))
    sub.add_parser("revoke").add_argument("id", type=int)
    args = parser.parse_args()
    db = open_db(args.dir)
    if args.action == "serve":
        asyncio.run(MemberGateway(db, os.environ["OWNER_ID"]).run())
    else:
        print(json.dumps(manage(db, args), ensure_ascii=False))


if __name__ == "__main__":
    main()
