// apps/server/src/__tests__/room.socket.test.ts

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { io as createClient, type Socket } from "socket.io-client";
import type {
  Result,
  RoomClosedPayload,
  RoomEntryResult,
  RoomSnapshot,
} from "@word-battle/shared";
import { createGameServer, type GameServer } from "../app";
import { loadConfig } from "../config/env";
import { createLogger } from "../infra/logger";

let server: GameServer;
let baseUrl = "";
const openClients: TestClient[] = [];

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** 이벤트를 놓치지 않도록 연결 직후부터 방 상태와 닫힘 알림을 모아 두는 테스트용 클라이언트 */
class TestClient {
  readonly socket: Socket;
  readonly states: RoomSnapshot[] = [];
  readonly closed: RoomClosedPayload[] = [];

  constructor() {
    this.socket = createClient(baseUrl, { forceNew: true, transports: ["websocket"] });
    this.socket.on("room:state", (room: RoomSnapshot) => this.states.push(room));
    this.socket.on("room:closed", (payload: RoomClosedPayload) => this.closed.push(payload));
    openClients.push(this);
  }

  async ready(): Promise<this> {
    if (this.socket.connected) return this;
    await new Promise<void>((resolve, reject) => {
      this.socket.once("connect", () => resolve());
      this.socket.once("connect_error", reject);
    });
    return this;
  }

  async request<T>(event: string, payload: unknown): Promise<Result<T>> {
    return (await this.socket.timeout(2000).emitWithAck(event, payload)) as Result<T>;
  }

  async stateWhere(predicate: (room: RoomSnapshot) => boolean, timeoutMs = 2000): Promise<RoomSnapshot> {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      const found = this.states.find(predicate);
      if (found) return found;
      await sleep(10);
    }
    throw new Error("기다리던 room:state 를 받지 못했습니다.");
  }

  async closedNotice(timeoutMs = 2000): Promise<RoomClosedPayload> {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      const found = this.closed[0];
      if (found) return found;
      await sleep(10);
    }
    throw new Error("기다리던 room:closed 를 받지 못했습니다.");
  }
}

async function newClient(): Promise<TestClient> {
  return new TestClient().ready();
}

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`요청 실패: ${result.error.code} ${result.error.message}`);
  return result.data;
}

async function createRoom(client: TestClient, nickname = "방장"): Promise<RoomEntryResult> {
  return unwrap(
    await client.request<RoomEntryResult>("room:create", { nickname, mode: "KO_CONSONANT", targetScore: 7 }),
  );
}

async function joinRoom(client: TestClient, roomCode: string, nickname = "손님"): Promise<RoomEntryResult> {
  return unwrap(await client.request<RoomEntryResult>("room:join", { roomCode, nickname }));
}

beforeAll(async () => {
  const config = loadConfig({
    NODE_ENV: "test",
    PORT: "0",
    LOG_LEVEL: "silent",
    CLIENT_ORIGINS: "http://localhost:5173",
  });
  server = createGameServer(config, createLogger(config));
  baseUrl = `http://localhost:${await server.start()}`;
});

afterEach(() => {
  while (openClients.length > 0) {
    openClients.pop()?.socket.close();
  }
});

afterAll(async () => {
  await server.stop();
});

describe("방 생성", () => {
  it("방을 만들면 방 코드와 설정, 재접속 토큰을 돌려준다", async () => {
    const host = await newClient();
    const result = await createRoom(host);

    expect(result.room.roomCode).toMatch(/^[A-Z0-9]{6}$/);
    expect(result.room.mode).toBe("KO_CONSONANT");
    expect(result.room.targetScore).toBe(7);
    expect(result.room.players).toHaveLength(1);
    expect(result.room.players[0]?.isHost).toBe(true);
    expect(result.reconnectToken.length).toBeGreaterThan(10);
  });

  it("목표 점수를 생략하면 기본값 5로 만든다", async () => {
    const host = await newClient();
    const result = unwrap(
      await host.request<RoomEntryResult>("room:create", { nickname: "방장", mode: "EN" }),
    );
    expect(result.room.targetScore).toBe(5);
    expect(result.room.hintEnabled).toBe(false);
  });

  it("잘못된 닉네임은 INVALID_PAYLOAD 와 field=nickname 으로 거부한다", async () => {
    const host = await newClient();
    const result = await host.request<RoomEntryResult>("room:create", {
      nickname: "   ",
      mode: "EN",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("INVALID_PAYLOAD");
      expect(result.error.field).toBe("nickname");
      expect(result.error.message).toContain("닉네임");
    }
  });

  it("범위를 벗어난 목표 점수는 거부한다", async () => {
    const host = await newClient();
    for (const targetScore of [2, 21]) {
      const result = await host.request<RoomEntryResult>("room:create", {
        nickname: "방장",
        mode: "EN",
        targetScore,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.field).toBe("targetScore");
    }
  });

  it("이미 방에 있는 연결이 또 방을 만들면 ALREADY_IN_ROOM", async () => {
    const host = await newClient();
    await createRoom(host);
    const second = await host.request<RoomEntryResult>("room:create", {
      nickname: "방장",
      mode: "EN",
    });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error.code).toBe("ALREADY_IN_ROOM");
  });
});

describe("방 입장과 준비", () => {
  it("게스트가 입장하면 방장도 갱신된 방 상태를 받는다", async () => {
    const host = await newClient();
    const guest = await newClient();
    const { room } = await createRoom(host);

    const entry = await joinRoom(guest, room.roomCode.toLowerCase());
    expect(entry.room.players.map((p) => p.nickname)).toEqual(["방장", "손님"]);

    const hostView = await host.stateWhere((r) => r.players.length === 2);
    expect(hostView.players[1]?.nickname).toBe("손님");
  });

  it("없는 방 코드는 ROOM_NOT_FOUND", async () => {
    const guest = await newClient();
    const result = await guest.request<RoomEntryResult>("room:join", {
      roomCode: "ZZZZZZ",
      nickname: "손님",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("ROOM_NOT_FOUND");
  });

  it("형식이 틀린 방 코드는 INVALID_PAYLOAD (field=roomCode)", async () => {
    const guest = await newClient();
    const result = await guest.request<RoomEntryResult>("room:join", {
      roomCode: "12",
      nickname: "손님",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("INVALID_PAYLOAD");
      expect(result.error.field).toBe("roomCode");
    }
  });

  it("세 번째 플레이어는 ROOM_FULL 로 거부되고 기존 방은 그대로다", async () => {
    const host = await newClient();
    const guest = await newClient();
    const third = await newClient();
    const { room } = await createRoom(host);
    await joinRoom(guest, room.roomCode);

    const result = await third.request<RoomEntryResult>("room:join", {
      roomCode: room.roomCode,
      nickname: "세번째",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("ROOM_FULL");

    const latest = host.states[host.states.length - 1];
    expect(latest?.players).toHaveLength(2);
  });

  it("게스트가 준비하면 방장 화면에 시작 가능 상태가 전달된다", async () => {
    const host = await newClient();
    const guest = await newClient();
    const { room } = await createRoom(host);
    await joinRoom(guest, room.roomCode);

    const ack = unwrap(await guest.request<RoomSnapshot>("player:ready", { ready: true }));
    expect(ack.canStart).toBe(true);

    const hostView = await host.stateWhere((r) => r.canStart);
    expect(hostView.players[1]?.ready).toBe(true);

    await guest.request<RoomSnapshot>("player:ready", { ready: false });
    const cancelled = await host.stateWhere((r) => !r.canStart && r.version > hostView.version);
    expect(cancelled.players[1]?.ready).toBe(false);
  });

  it("방장은 준비할 수 없다 (NOT_ALLOWED)", async () => {
    const host = await newClient();
    await createRoom(host);
    const result = await host.request<RoomSnapshot>("player:ready", { ready: true });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NOT_ALLOWED");
  });

  it("방에 들어가기 전에는 준비할 수 없다 (NOT_IN_ROOM)", async () => {
    const stranger = await newClient();
    const result = await stranger.request<RoomSnapshot>("player:ready", { ready: true });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NOT_IN_ROOM");
  });
});

describe("나가기와 연결 끊김", () => {
  it("게스트가 나가면 방장은 한 명만 남은 상태를 받고, 새 게스트가 들어올 수 있다", async () => {
    const host = await newClient();
    const guest = await newClient();
    const { room } = await createRoom(host);
    await joinRoom(guest, room.roomCode);
    await host.stateWhere((r) => r.players.length === 2);

    unwrap(await guest.request("room:leave", {}));
    const hostView = await host.stateWhere((r) => r.players.length === 1);
    expect(hostView.canStart).toBe(false);

    const another = await newClient();
    const entry = await joinRoom(another, room.roomCode, "새손님");
    expect(entry.room.players).toHaveLength(2);
  });

  it("방장이 나가면 게스트에게 room:closed 가 전달되고 방 코드는 더 이상 쓸 수 없다", async () => {
    const host = await newClient();
    const guest = await newClient();
    const { room } = await createRoom(host);
    await joinRoom(guest, room.roomCode);

    unwrap(await host.request("room:leave", {}));
    const notice = await guest.closedNotice();
    expect(notice).toEqual({ roomCode: room.roomCode, reason: "HOST_LEFT" });

    const late = await newClient();
    const result = await late.request<RoomEntryResult>("room:join", {
      roomCode: room.roomCode,
      nickname: "늦은손님",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("ROOM_NOT_FOUND");
  });

  it("방이 닫힌 뒤 게스트의 오래된 세션으로 준비하면 NOT_IN_ROOM, 이후 새 방을 만들 수 있다", async () => {
    const host = await newClient();
    const guest = await newClient();
    const { room } = await createRoom(host);
    await joinRoom(guest, room.roomCode);
    unwrap(await host.request("room:leave", {}));
    await guest.closedNotice();

    const ready = await guest.request<RoomSnapshot>("player:ready", { ready: true });
    expect(ready.ok).toBe(false);
    if (!ready.ok) expect(ready.error.code).toBe("NOT_IN_ROOM");

    const fresh = await createRoom(guest, "새방장");
    expect(fresh.room.roomCode).not.toBe(room.roomCode);
  });

  it("방에 없는 연결이 나가기를 요청하면 NOT_IN_ROOM", async () => {
    const stranger = await newClient();
    const result = await stranger.request("room:leave", {});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NOT_IN_ROOM");
  });

  it("게스트의 연결이 끊기면 방장 화면에 연결 끊김과 시작 불가가 표시된다", async () => {
    const host = await newClient();
    const guest = await newClient();
    const { room } = await createRoom(host);
    await joinRoom(guest, room.roomCode);
    await guest.request<RoomSnapshot>("player:ready", { ready: true });
    await host.stateWhere((r) => r.canStart);

    guest.socket.close();
    const hostView = await host.stateWhere((r) => r.players[1]?.connected === false);
    expect(hostView.canStart).toBe(false);
    expect(hostView.players).toHaveLength(2);
  });
});
