// apps/server/src/__tests__/RoomService.test.ts

import { beforeEach, describe, expect, it } from "vitest";
import { RoomService } from "../application/RoomService";
import { DomainError } from "../domain/errors";
import type { IdGenerator } from "../infra/ids";
import { InMemoryRoomStore } from "../infra/store/InMemoryRoomStore";

/** 예측 가능한 식별자를 만드는 테스트용 생성기 */
function sequentialIds(roomCodes: string[]): IdGenerator {
  let player = 0;
  let token = 0;
  let code = 0;
  return {
    roomCode: () => roomCodes[Math.min(code++, roomCodes.length - 1)] as string,
    playerId: () => `player-${++player}`,
    reconnectToken: () => `token-${++token}`,
    gameId: () => "game-1",
    roundId: () => "round-1",
  };
}

function expectDomainError(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(DomainError);
    expect((err as DomainError).code).toBe(code);
    return;
  }
  throw new Error(`DomainError(${code}) 가 발생해야 합니다.`);
}

let store: InMemoryRoomStore;
let service: RoomService;

beforeEach(() => {
  store = new InMemoryRoomStore();
  service = new RoomService(store, sequentialIds(["AAAAAA", "BBBBBB", "CCCCCC"]));
});

const hostInput = { nickname: "방장", mode: "EN", targetScore: 5, hintEnabled: false } as const;

describe("방 생성", () => {
  it("방장이 포함된 대기 중인 방을 만든다", () => {
    const result = service.createRoom(hostInput);

    expect(result.playerId).toBe("player-1");
    expect(result.reconnectToken).toBe("token-1");
    expect(result.room.roomCode).toBe("AAAAAA");
    expect(result.room.status).toBe("WAITING");
    expect(result.room.mode).toBe("EN");
    expect(result.room.targetScore).toBe(5);
    expect(result.room.players).toEqual([
      { playerId: "player-1", nickname: "방장", isHost: true, ready: false, connected: true, isBot: false, reconnectDeadline: null },
    ]);
    expect(result.room.canStart).toBe(false);
  });

  it("스냅샷에는 재접속 토큰이 포함되지 않는다", () => {
    const { room } = service.createRoom(hostInput);
    expect(JSON.stringify(room)).not.toContain("token-1");
  });

  it("방 코드가 이미 쓰이고 있으면 다른 코드를 다시 뽑는다", () => {
    service = new RoomService(store, sequentialIds(["AAAAAA", "AAAAAA", "BBBBBB"]));
    expect(service.createRoom(hostInput).room.roomCode).toBe("AAAAAA");
    expect(service.createRoom(hostInput).room.roomCode).toBe("BBBBBB");
  });

  it("사용 가능한 방 코드를 끝내 찾지 못하면 오류를 던진다", () => {
    service = new RoomService(store, sequentialIds(["AAAAAA"]));
    service.createRoom(hostInput);
    expect(() => service.createRoom(hostInput)).toThrow();
  });
});

describe("방 입장", () => {
  it("게스트가 입장하면 두 명이 보이고 아직 시작할 수 없다", () => {
    service.createRoom(hostInput);
    const { room, playerId } = service.joinRoom({ roomCode: "AAAAAA", nickname: "손님" });

    expect(playerId).toBe("player-2");
    expect(room.players.map((p) => p.nickname)).toEqual(["방장", "손님"]);
    expect(room.players[1]?.isHost).toBe(false);
    expect(room.canStart).toBe(false);
  });

  it("닉네임이 같아도 입장할 수 있다 (중복 허용)", () => {
    service.createRoom(hostInput);
    const { room } = service.joinRoom({ roomCode: "AAAAAA", nickname: "방장" });
    expect(room.players).toHaveLength(2);
  });

  it("없는 방은 ROOM_NOT_FOUND", () => {
    expectDomainError(
      () => service.joinRoom({ roomCode: "ZZZZZZ", nickname: "손님" }),
      "ROOM_NOT_FOUND",
    );
  });

  it("세 번째 입장은 ROOM_FULL", () => {
    service.createRoom(hostInput);
    service.joinRoom({ roomCode: "AAAAAA", nickname: "손님" });
    expectDomainError(
      () => service.joinRoom({ roomCode: "AAAAAA", nickname: "세번째" }),
      "ROOM_FULL",
    );
  });

  it("게임이 시작된 방은 ROOM_ALREADY_STARTED (가득 찬 경우보다 먼저 검사)", () => {
    service.createRoom(hostInput);
    service.joinRoom({ roomCode: "AAAAAA", nickname: "손님" });
    const room = store.get("AAAAAA");
    if (!room) throw new Error("방이 있어야 합니다.");
    room.status = "PLAYING";

    expectDomainError(
      () => service.joinRoom({ roomCode: "AAAAAA", nickname: "세번째" }),
      "ROOM_ALREADY_STARTED",
    );
  });
});

describe("준비", () => {
  const host = { roomCode: "AAAAAA", playerId: "player-1" };
  const guest = { roomCode: "AAAAAA", playerId: "player-2" };

  beforeEach(() => {
    service.createRoom(hostInput);
    service.joinRoom({ roomCode: "AAAAAA", nickname: "손님" });
  });

  it("게스트가 준비하면 방장이 시작할 수 있다", () => {
    const room = service.setGuestReady(guest, true);
    expect(room.players[1]?.ready).toBe(true);
    expect(room.canStart).toBe(true);
  });

  it("게스트가 준비를 취소하면 시작할 수 없다", () => {
    service.setGuestReady(guest, true);
    const room = service.setGuestReady(guest, false);
    expect(room.canStart).toBe(false);
  });

  it("방장은 준비할 수 없다 (NOT_ALLOWED)", () => {
    expectDomainError(() => service.setGuestReady(host, true), "NOT_ALLOWED");
  });

  it("방이나 플레이어가 없으면 NOT_IN_ROOM", () => {
    expectDomainError(
      () => service.setGuestReady({ roomCode: "ZZZZZZ", playerId: "player-2" }, true),
      "NOT_IN_ROOM",
    );
    expectDomainError(
      () => service.setGuestReady({ roomCode: "AAAAAA", playerId: "ghost" }, true),
      "NOT_IN_ROOM",
    );
  });

  it("게스트가 연결이 끊기면 준비해 두었어도 시작할 수 없다", () => {
    service.setGuestReady(guest, true);
    const room = service.markDisconnected(guest, 1000);
    expect(room?.players[1]?.connected).toBe(false);
    expect(room?.canStart).toBe(false);
  });

  it("상태가 바뀔 때마다 version 이 커진다", () => {
    const before = service.setGuestReady(guest, true).version;
    const after = service.setGuestReady(guest, false).version;
    expect(after).toBeGreaterThan(before);
  });
});

describe("나가기", () => {
  beforeEach(() => {
    service.createRoom(hostInput);
    service.joinRoom({ roomCode: "AAAAAA", nickname: "손님" });
  });

  it("게스트가 나가면 자리가 비고 다른 사람이 입장할 수 있다", () => {
    const outcome = service.leaveRoom({ roomCode: "AAAAAA", playerId: "player-2" });
    expect(outcome.type).toBe("left");
    if (outcome.type === "left") {
      expect(outcome.room.players).toHaveLength(1);
      expect(outcome.room.canStart).toBe(false);
    }

    const rejoin = service.joinRoom({ roomCode: "AAAAAA", nickname: "새손님" });
    expect(rejoin.room.players.map((p) => p.nickname)).toEqual(["방장", "새손님"]);
    expect(rejoin.room.players[1]?.ready).toBe(false);
  });

  it("방장이 나가면 방이 닫힌다", () => {
    const outcome = service.leaveRoom({ roomCode: "AAAAAA", playerId: "player-1" });
    expect(outcome).toEqual({ type: "closed", roomCode: "AAAAAA" });
    expect(store.has("AAAAAA")).toBe(false);
    expectDomainError(
      () => service.joinRoom({ roomCode: "AAAAAA", nickname: "손님" }),
      "ROOM_NOT_FOUND",
    );
  });

  it("이미 나간 플레이어가 다시 나가려 하면 NOT_IN_ROOM", () => {
    service.leaveRoom({ roomCode: "AAAAAA", playerId: "player-2" });
    expectDomainError(
      () => service.leaveRoom({ roomCode: "AAAAAA", playerId: "player-2" }),
      "NOT_IN_ROOM",
    );
  });
});

describe("연결 끊김 표시", () => {
  it("이미 사라진 방이면 null 을 반환한다", () => {
    expect(service.markDisconnected({ roomCode: "ZZZZZZ", playerId: "x" }, 1000)).toBeNull();
  });

  it("방장 연결이 끊겨도 방은 유지되고 연결 상태만 바뀐다", () => {
    service.createRoom(hostInput);
    const room = service.markDisconnected({ roomCode: "AAAAAA", playerId: "player-1" }, 1000);
    expect(room?.players[0]?.connected).toBe(false);
    expect(store.has("AAAAAA")).toBe(true);
  });
});
