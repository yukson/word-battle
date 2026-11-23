// apps/server/src/__tests__/ConnectionService.test.ts

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RECONNECT_WAIT_MS, type GameView, type RoomClosedReason } from "@word-battle/shared";
import { ConnectionService } from "../application/ConnectionService";
import { DEFAULT_TIMING, GameService } from "../application/GameService";
import { RoomService, type PlayerRef } from "../application/RoomService";
import { DomainError } from "../domain/errors";
import { systemScheduler } from "../infra/clock";
import { InMemoryDictionary } from "../infra/dictionary/InMemoryDictionary";
import type { IdGenerator } from "../infra/ids";
import { InMemoryRoomStore } from "../infra/store/InMemoryRoomStore";

const { letterMs, wordMs } = DEFAULT_TIMING;
const HOST: PlayerRef = { roomCode: "ROOM01", playerId: "host" };
const GUEST: PlayerRef = { roomCode: "ROOM01", playerId: "guest" };

let store: InMemoryRoomStore;
let rooms: RoomService;
let games: GameService;
let connections: ConnectionService;
let tokens: Record<string, string>;
/** 방이 닫히기 직전까지 받은 마지막 게임 상태 (플레이어별) */
let lastViews: Record<string, GameView>;
let closed: { roomCode: string; reason: RoomClosedReason }[];

function ids(): IdGenerator {
  let player = 0;
  let n = 0;
  return {
    roomCode: () => "ROOM01",
    playerId: () => (player++ === 0 ? "host" : "guest"),
    reconnectToken: () => `secret-${++n}`,
    gameId: () => `game-${++n}`,
    roundId: () => `round-${++n}`,
  };
}

function expectError(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(DomainError);
    expect((err as DomainError).code).toBe(code);
    return;
  }
  throw new Error(`DomainError(${code}) 가 발생해야 합니다.`);
}

function view(ref: PlayerRef): GameView {
  const v = games.viewFor(ref.roomCode, ref.playerId);
  if (!v) throw new Error("게임 상태가 있어야 합니다.");
  return v;
}

function resume(ref: PlayerRef): void {
  rooms.resume({ roomCode: ref.roomCode, playerId: ref.playerId, reconnectToken: tokens[ref.playerId] ?? "" });
  connections.playerResumed(ref);
}

function startGameAndReveal(): void {
  games.startGame(HOST);
  const { gameId, roundId } = view(HOST);
  games.submitLetter(HOST, { gameId, roundId, letter: "B" });
  games.submitLetter(GUEST, { gameId, roundId, letter: "K" });
  vi.advanceTimersByTime(letterMs);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-23T00:00:00Z"));
  store = new InMemoryRoomStore();
  const generator = ids();
  rooms = new RoomService(store, generator);
  games = new GameService({
    store,
    dictionary: new InMemoryDictionary({ en: ["BOOK", "BANK"], ko: ["김밥"] }),
    scheduler: systemScheduler,
    random: { int: () => 0 },
    ids: generator,
    timing: DEFAULT_TIMING,
    onChange: () => undefined,
    reportError: (err) => {
      throw err;
    },
  });
  lastViews = {};
  closed = [];
  connections = new ConnectionService({
    store,
    rooms,
    games,
    scheduler: systemScheduler,
    waitMs: RECONNECT_WAIT_MS,
    effects: {
      publish: (roomCode) => {
        for (const id of ["host", "guest"]) {
          const v = games.viewFor(roomCode, id);
          if (v) lastViews[id] = v;
        }
      },
      closeRoom: (roomCode, reason) => closed.push({ roomCode, reason }),
    },
  });

  const host = rooms.createRoom({ nickname: "방장", mode: "EN", targetScore: 5, hintEnabled: false });
  const guest = rooms.joinRoom({ roomCode: "ROOM01", nickname: "손님" });
  tokens = { host: host.reconnectToken, guest: guest.reconnectToken };
  rooms.setGuestReady(GUEST, true);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("재접속 토큰", () => {
  it("토큰이 맞으면 같은 자리로 돌아온다", () => {
    connections.playerDisconnected(GUEST);
    resume(GUEST);
    const guest = rooms.snapshot("ROOM01")?.players[1];
    expect(guest).toMatchObject({ playerId: "guest", connected: true, reconnectDeadline: null });
  });

  it("토큰이 틀리거나 방·플레이어가 없으면 SESSION_INVALID", () => {
    expectError(() => rooms.resume({ roomCode: "ROOM01", playerId: "guest", reconnectToken: "wrong" }), "SESSION_INVALID");
    expectError(() => rooms.resume({ roomCode: "ROOM01", playerId: "ghost", reconnectToken: tokens.guest ?? "" }), "SESSION_INVALID");
    expectError(() => rooms.resume({ roomCode: "ZZZZZZ", playerId: "guest", reconnectToken: tokens.guest ?? "" }), "SESSION_INVALID");
  });

  it("서버는 토큰 원문을 보관하지 않는다", () => {
    const room = store.get("ROOM01");
    expect(JSON.stringify(room)).not.toContain(tokens.guest);
  });
});

describe("대기실에서 끊김", () => {
  it("끊기면 30초 마감 시각이 표시되고 시작할 수 없다", () => {
    connections.playerDisconnected(GUEST);
    const snapshot = rooms.snapshot("ROOM01");
    expect(snapshot?.players[1]).toMatchObject({ connected: false, reconnectDeadline: Date.now() + RECONNECT_WAIT_MS });
    expect(snapshot?.canStart).toBe(false);
  });

  it("30초 안에 돌아오면 자리와 준비 상태가 그대로이고, 타이머는 취소된다", () => {
    connections.playerDisconnected(GUEST);
    vi.advanceTimersByTime(RECONNECT_WAIT_MS - 1);
    resume(GUEST);
    vi.advanceTimersByTime(RECONNECT_WAIT_MS * 2);
    const snapshot = rooms.snapshot("ROOM01");
    expect(snapshot?.players).toHaveLength(2);
    expect(snapshot?.players[1]?.ready).toBe(true);
    expect(snapshot?.canStart).toBe(true);
  });

  it("게스트가 30초 안에 돌아오지 않으면 자리가 빈다", () => {
    connections.playerDisconnected(GUEST);
    vi.advanceTimersByTime(RECONNECT_WAIT_MS);
    expect(rooms.snapshot("ROOM01")?.players.map((p) => p.playerId)).toEqual(["host"]);
    expect(closed).toEqual([]);
  });

  it("방장이 30초 안에 돌아오지 않으면 방이 닫힌다", () => {
    connections.playerDisconnected(HOST);
    vi.advanceTimersByTime(RECONNECT_WAIT_MS);
    expect(store.has("ROOM01")).toBe(false);
    expect(closed).toEqual([{ roomCode: "ROOM01", reason: "HOST_DISCONNECTED" }]);
  });
});

describe("게임 중 끊김: 일시정지와 재개", () => {
  it("끊기면 게임이 멈추고, 남은 시간은 흐르지 않으며, 제출은 거부된다", () => {
    startGameAndReveal();
    vi.advanceTimersByTime(10_000); // 단어 입력 20초 남음
    connections.playerDisconnected(GUEST);

    const paused = view(HOST);
    expect(paused.phase).toBe("WORD_INPUT");
    expect(paused.phaseEndsAt).toBeNull();
    expect(paused.paused).toEqual({
      waitingForPlayerIds: ["guest"],
      deadline: Date.now() + RECONNECT_WAIT_MS,
      remainingMs: wordMs - 10_000,
    });

    vi.advanceTimersByTime(25_000); // 원래라면 이미 무승부가 됐을 시간
    expect(view(HOST).phase).toBe("WORD_INPUT");
    const { gameId, roundId } = view(HOST);
    expectError(() => games.submitWord(HOST, { gameId, roundId, word: "BOOK" }), "GAME_PAUSED");
  });

  it("돌아오면 멈췄던 남은 시간부터 다시 흐른다", () => {
    startGameAndReveal();
    vi.advanceTimersByTime(10_000);
    connections.playerDisconnected(GUEST);
    vi.advanceTimersByTime(25_000);
    resume(GUEST);

    const resumed = view(GUEST);
    expect(resumed.paused).toBeNull();
    expect(resumed.phaseEndsAt).toBe(Date.now() + wordMs - 10_000);

    vi.advanceTimersByTime(wordMs - 10_000 - 1);
    expect(view(HOST).phase).toBe("WORD_INPUT");
    vi.advanceTimersByTime(1);
    expect(view(HOST).lastResult?.outcome).toBe("DRAW");
  });

  it("글자 선택 중 끊겼다 돌아와도 이미 고른 글자는 그대로다", () => {
    games.startGame(HOST);
    const { gameId, roundId } = view(HOST);
    games.submitLetter(HOST, { gameId, roundId, letter: "B" });
    connections.playerDisconnected(GUEST);
    resume(GUEST);
    expect(view(HOST).myLetter).toBe("B");
    expect(view(GUEST).opponentLetterSubmitted).toBe(true);
  });

  it("게스트가 30초 안에 돌아오지 않으면 방장의 승리로 끝나고 방장은 새 상대를 기다린다", () => {
    startGameAndReveal();
    connections.playerDisconnected(GUEST);
    vi.advanceTimersByTime(RECONNECT_WAIT_MS);

    expect(lastViews.host?.final).toEqual({ winnerPlayerId: "host", reason: "OPPONENT_DISCONNECTED", totalRounds: 0 });
    const snapshot = rooms.snapshot("ROOM01");
    expect(snapshot?.players.map((p) => p.playerId)).toEqual(["host"]);
    expect(snapshot?.status).toBe("WAITING");
    expectError(() => rooms.resume({ roomCode: "ROOM01", playerId: "guest", reconnectToken: tokens.guest ?? "" }), "SESSION_INVALID");
  });

  it("방장이 30초 안에 돌아오지 않으면 게스트가 승리 결과를 먼저 받고 방이 닫힌다", () => {
    startGameAndReveal();
    connections.playerDisconnected(HOST);
    vi.advanceTimersByTime(RECONNECT_WAIT_MS);

    expect(lastViews.guest?.final).toEqual({ winnerPlayerId: "guest", reason: "OPPONENT_DISCONNECTED", totalRounds: 0 });
    expect(closed).toEqual([{ roomCode: "ROOM01", reason: "HOST_DISCONNECTED" }]);
    expect(store.has("ROOM01")).toBe(false);
  });
});

describe("게임 중 두 사람 모두 끊김", () => {
  it("먼저 시간이 지난 쪽은 기권, 나중에 돌아온 쪽이 이긴다", () => {
    startGameAndReveal();
    connections.playerDisconnected(HOST);
    vi.advanceTimersByTime(10_000);
    connections.playerDisconnected(GUEST);

    vi.advanceTimersByTime(RECONNECT_WAIT_MS - 10_000); // 방장 시간 만료 (게스트는 10초 남음)
    expect(store.has("ROOM01")).toBe(true);
    expect(view(GUEST).final).toBeNull();
    expectError(() => rooms.resume({ roomCode: "ROOM01", playerId: "host", reconnectToken: tokens.host ?? "" }), "SESSION_INVALID");

    vi.advanceTimersByTime(5_000);
    resume(GUEST);
    expect(lastViews.guest?.final).toEqual({ winnerPlayerId: "guest", reason: "OPPONENT_DISCONNECTED", totalRounds: 0 });
    // 기권한 방장은 나간 것으로 처리되어 방이 닫힌다.
    expect(closed).toEqual([{ roomCode: "ROOM01", reason: "HOST_DISCONNECTED" }]);
  });

  it("둘 다 돌아오지 않으면 승부 없이 방이 지워진다", () => {
    startGameAndReveal();
    connections.playerDisconnected(HOST);
    connections.playerDisconnected(GUEST);
    vi.advanceTimersByTime(RECONNECT_WAIT_MS);
    expect(store.has("ROOM01")).toBe(false);

    // 남은 타이머가 있더라도 오류 없이 지나간다.
    vi.advanceTimersByTime(RECONNECT_WAIT_MS * 2);
    expect(store.size()).toBe(0);
  });

  it("한 명이 먼저 돌아와도 상대를 기다리는 동안 게임은 멈춰 있다", () => {
    startGameAndReveal();
    connections.playerDisconnected(HOST);
    connections.playerDisconnected(GUEST);
    resume(GUEST);
    const v = view(GUEST);
    expect(v.paused?.waitingForPlayerIds).toEqual(["host"]);
    resume(HOST);
    expect(view(GUEST).paused).toBeNull();
  });
});

describe("게임이 끝난 뒤 끊김", () => {
  it("결과 화면에서 끊긴 게스트가 돌아오지 않으면 자리가 빈다", () => {
    startGameAndReveal();
    games.handlePlayerLeaving(HOST); // 게임을 끝내기 위해 사용 (방장 승리 처리와 무관)
    connections.playerDisconnected(GUEST);
    vi.advanceTimersByTime(RECONNECT_WAIT_MS);
    expect(rooms.snapshot("ROOM01")?.players).toHaveLength(1);
  });
});
