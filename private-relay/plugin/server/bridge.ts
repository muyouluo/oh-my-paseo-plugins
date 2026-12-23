import { createServer, type Server } from "node:http";
import { request } from "node:https";
import type { Socket } from "node:net";

export interface Binding {
  address: string;
  key: string;
  serverId: string;
  port: number;
}

// Paseo advertises a separate mobile endpoint. Only the daemon uses this loopback
// adapter. Never send the membership credential to mobile, through a URL, or to another host.
export class Bridge {
  private server: Server | undefined;
  private peers = new Set<Socket>();
  private control = new Set<Socket>();
  get online() {
    return this.control.size > 0;
  }

  async start(binding: Binding): Promise<number> {
    if (this.server) throw new Error("Already listening");
    const [hostname, port] = binding.address.split(":");
    const server = createServer((_req, res) => {
      res.writeHead(403, { Connection: "close" });
      res.end();
    });
    server.headersTimeout = 7000;
    server.maxConnections = 32;
    server.on("upgrade", (req, local, head) => {
      const path = req.url ?? "";
      const key = req.headers["sec-websocket-key"] ?? "";
      const prefix = `/ws?serverId=${binding.serverId}&role=server&v=2`;
      const isControl = path === prefix;
      if (
        req.method !== "GET" ||
        req.headers.origin ||
        req.headers["sec-websocket-version"] !== "13" ||
        !/^[A-Za-z0-9+/]{22}==$/.test(key) ||
        !path.startsWith(prefix) ||
        (!isControl && !/^&connectionId=[A-Za-z0-9_-]{1,128}$/.test(path.slice(prefix.length)))
      ) {
        local.destroy();
        return;
      }
      const socket = local as Socket;
      this.peers.add(socket);
      const upstream = request({
        hostname,
        port,
        method: "GET",
        path,
        agent: false,
        headers: {
          Upgrade: "websocket",
          Connection: "Upgrade",
          "Sec-WebSocket-Version": "13",
          "Sec-WebSocket-Key": key,
          Authorization: `Bearer ${binding.key}`,
        },
      });
      const timer = setTimeout(() => upstream.destroy(), 8500);
      socket.on("error", () => socket.destroy());
      socket.once("close", () => {
        clearTimeout(timer);
        upstream.destroy();
        this.peers.delete(socket);
        this.control.delete(socket);
      });
      upstream.on("error", () => socket.destroy());
      upstream.on("response", (res) => {
        res.destroy();
        socket.destroy();
      });
      upstream.on("upgrade", (res, remote, initial) => {
        clearTimeout(timer);
        const accept = res.headers["sec-websocket-accept"] ?? "";
        if (socket.destroyed || res.statusCode !== 101 || !/^[A-Za-z0-9+/]{27}=$/.test(accept)) {
          remote.destroy();
          socket.destroy();
          return;
        }
        remote.on("error", () => remote.destroy());
        remote.once("close", () => socket.destroy());
        socket.once("close", () => remote.destroy());
        socket.write(
          "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " +
            accept +
            "\r\n\r\n",
        );
        if (head.length) remote.write(head);
        if (initial.length) socket.write(initial);
        if (isControl) this.control.add(socket);
        remote.pipe(socket).pipe(remote);
      });
      upstream.end();
    });
    return new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(binding.port, "127.0.0.1", () => {
        const address = server.address();
        if (!address || typeof address === "string") {
          server.close();
          reject(new Error("No local listener"));
          return;
        }
        this.server = server;
        resolve(address.port);
      });
    });
  }
  close() {
    this.server?.close();
    this.server?.closeAllConnections();
    this.server = undefined;
    for (const peer of this.peers) peer.destroy();
    this.control.clear();
  }
}
