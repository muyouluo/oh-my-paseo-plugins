import asyncio
import secrets
import tempfile
import unittest
from types import SimpleNamespace
from pathlib import Path

from gateway.gateway import MemberGateway, digest, open_db, manage


def sid():
    return "srv_" + secrets.token_urlsafe(9)


class RelayTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = open_db(Path(tmp.name))
        self.addCleanup(self.db.close)
        self.gateway = MemberGateway(self.db, sid())
        self.alice = self.invite("a")
        self.bob = self.invite("b")

    def invite(self, label):
        invite = manage(self.db, SimpleNamespace(action="issue", label=label, hash=None, hours=1, kib=16))
        return dict(code=invite["code"], serverId=sid(), key=secrets.token_urlsafe(32))

    def socket(self, person, role="server", key=None):
        path = "/ws?serverId=" + person["serverId"] + "&role=" + role + "&v=2"
        return self.gateway.route(path, "Bearer " + (key or person["key"]))

    def test_binding(self):
        a, b = self.alice, self.bob
        self.assertFalse(self.gateway.enroll(dict(a, serverId=self.gateway.owner), True))
        self.assertFalse(self.gateway.enroll(dict(a, serverId="bad"), True))
        self.assertTrue(self.gateway.enroll(a, False))
        self.assertFalse(self.socket(a))
        self.assertTrue(self.gateway.enroll(a, True))
        self.assertTrue(self.gateway.enroll(a, True))
        self.assertFalse(self.gateway.enroll(dict(b, code=a["code"]), True))
        self.assertFalse(self.gateway.enroll(dict(b, serverId=a["serverId"]), True))
        self.assertTrue(self.gateway.enroll(b, True))
        self.assertFalse(self.socket(a, key=b["key"]))
        self.assertTrue(self.socket(a))
        self.assertFalse(self.gateway.route("/ws?serverId="+a["serverId"]+"&role=client&v=2&connectionId=xx", ""))
        self.assertFalse(self.gateway.route("/ws?serverId="+a["serverId"]+"&role=client&v=2&role=server", ""))
        self.assertNotIn(a["key"], str([tuple(r) for r in self.db.execute("select * from members")]))
        self.assertIsNone(self.db.execute("select invite from members where id=1").fetchone()[0])

    def test_expiry_and_revocation(self):
        self.db.execute("update members set expires=1 where id=1")
        self.assertFalse(self.gateway.enroll(self.alice, True))
        self.assertTrue(self.gateway.enroll(self.bob, True))
        manage(self.db, SimpleNamespace(action="revoke", id=2))
        self.assertFalse(self.socket(self.bob, "client"))
        self.assertFalse(self.socket(self.bob))
        self.assertFalse(self.gateway.enroll(self.bob, True))

    async def test_tunnel_and_limits(self):
        async def echo(r, w):
            try:
                header = await r.readuntil(b"\r\n\r\n")
                self.assertNotIn(b"Authorization", header)
                w.write(b"HTTP/1.1 101 Switching Protocols\r\n\r\n")
                while data := await r.read(8192):
                    w.write(data)
                    await w.drain()
            finally:
                w.close()

        back = await asyncio.start_server(echo, "127.0.0.1", 0)
        self.gateway.port = back.sockets[0].getsockname()[1]
        front = await asyncio.start_server(self.gateway.serve, "127.0.0.1", 0)

        async def connect(user):
            self.assertTrue(self.gateway.enroll(user, True))
            r, w = await asyncio.open_connection("127.0.0.1", front.sockets[0].getsockname()[1])
            w.write((f"GET /ws?serverId={user['serverId']}&role=server&v=2 HTTP/1.1\r\n"
                     f"Authorization: Bearer {user['key']}\r\nUpgrade: websocket\r\n"
                     "Sec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
            self.assertIn(b"101", await r.readuntil(b"\r\n\r\n"))
            return r, w

        async with back, front:
            ar, aw = await connect(self.alice)
            br, bw = await connect(self.bob)
            try:
                t = asyncio.get_running_loop().time()
                aw.write(b"x"*8192)
                self.assertEqual(await asyncio.wait_for(ar.readexactly(8192), 3), b"x"*8192)
                self.assertGreaterEqual(asyncio.get_running_loop().time()-t, .45)
                manage(self.db, SimpleNamespace(action="limit", id=2, kib=64))
                manage(self.db, SimpleNamespace(action="revoke", id=1))
                self.gateway.flush()
                self.assertEqual(self.gateway.limits[2], 64)
                self.assertFalse(await asyncio.wait_for(ar.read(1), 1))
                bw.write(b"second")
                self.assertEqual(await asyncio.wait_for(br.readexactly(6), 1), b"second")
                self.gateway.flush()
                self.assertEqual([r["sent"] for r in manage(self.db, SimpleNamespace(action="list"))], [8192,6])
            finally:
                aw.close()
                bw.close()
                await asyncio.sleep(.05)


if __name__ == "__main__":
    unittest.main()
