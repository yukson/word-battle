// apps/server/src/__tests__/system.test.ts

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { io as createClient, type Socket } from "socket.io-client";
import { createGameServer, type GameServer } from "../app";
import { loadConfig } from "../config/env";
import { createLogger } from "../infra/logger";

let server: GameServer;
let baseUrl = "";
const openSockets: Socket[] = [];

function connect(): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = createClient(baseUrl, { forceNew: true, transports: ["websocket"] });
    openSockets.push(socket);
    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", reject);
  });
}

beforeAll(async () => {
  const config = loadConfig({
    NODE_ENV: "test",
    PORT: "0",
    LOG_LEVEL: "silent",
    CLIENT_ORIGINS: "http://localhost:5173",
  });
  server = createGameServer(config, createLogger(config));
  const port = await server.start();
  baseUrl = `http://localhost:${port}`;
});

afterEach(() => {
  while (openSockets.length > 0) {
    openSockets.pop()?.close();
  }
});

afterAll(async () => {
  await server.stop();
});

describe("HTTP", () => {
  it("GET /health 는 200과 status=ok 를 반환한다", async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe("ok");
  });

  it("없는 경로는 404 NOT_FOUND 를 반환한다", async () => {
    const res = await fetch(`${baseUrl}/nope`);
    expect(res.status).toBe(404);
    const body = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("NOT_FOUND");
  });
});

describe("Socket.IO system:ping", () => {
  it("연결 직후 system:welcome 을 받는다", async () => {
    const socket = createClient(baseUrl, { forceNew: true, transports: ["websocket"] });
    openSockets.push(socket);
    const welcome = await new Promise<{ serverTime: number }>((resolve, reject) => {
      socket.once("system:welcome", resolve);
      socket.once("connect_error", reject);
    });
    expect(typeof welcome.serverTime).toBe("number");
  });

  it("올바른 payload 에는 clientTime 에코와 serverTime 을 돌려준다", async () => {
    const socket = await connect();
    const result = await socket.timeout(2000).emitWithAck("system:ping", { clientTime: 123 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.clientTime).toBe(123);
      expect(typeof result.data.serverTime).toBe("number");
    }
  });

  it("잘못된 payload 는 INVALID_PAYLOAD 로 거부한다", async () => {
    const socket = await connect();
    for (const bad of [{ clientTime: "abc" }, {}, null, "ping", 42]) {
      const result = await socket.timeout(2000).emitWithAck("system:ping", bad);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("INVALID_PAYLOAD");
      }
    }
  });

  it("ack 없이 요청해도 서버가 죽지 않고 이후 요청을 처리한다", async () => {
    const socket = await connect();
    socket.emit("system:ping", { clientTime: 1 });
    const result = await socket.timeout(2000).emitWithAck("system:ping", { clientTime: 2 });
    expect(result.ok).toBe(true);
  });
});
