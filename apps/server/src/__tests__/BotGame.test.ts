// apps/server/src/__tests__/BotGame.test.ts

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ENGLISH_LETTERS, type BotDifficulty, type GameView } from "@word-battle/shared";
import { DEFAULT_TIMING, GameService } from "../application/GameService";
import { RoomService, type PlayerRef } from "../application/RoomService";
import { DomainError } from "../domain/errors";
import { BOT_PROFILES } from "../domain/game/bot";
import { systemScheduler, type RandomSource } from "../infra/clock";
import { InMemoryDictionary } from "../infra/dictionary/InMemoryDictionary";
import type { IdGenerator } from "../infra/ids";
import { InMemoryRoomStore } from "../infra/store/InMemoryRoomStore";

const { letterMs, wordMs, resultMs } = DEFAULT_TIMING;

/**
 * 호출 범위로 용도를 구분하는 난수.
 * - 알파벳 26개 중 고르기: letterIndex
 * - 0~99 (AI 가 이번 라운드를 놓칠지): missRoll
 * - 그 밖(시점·단어 고르기): 항상 0 → 가장 이른 시점, 가장 자주 쓰는 단어
 */
class RangeRandom implements RandomSource {
  letterIndex = ENGLISH_LETTERS.indexOf("K");
  missRoll = 99;
  int(maxExclusive: number): number {
    if (maxExclusive === ENGLISH_LETTERS.length) return this.letterIndex;
    if (maxExclusive === 100) return this.missRoll;
    return 0;
  }
}

function sequentialIds(): IdGenerator {
  let players = 0;
  let n = 0;
  return {
    roomCode: () => "SOLO01",
    playerId: () => (players++ === 0 ? "me" : "bot"),
    reconnectToken: () => `token-${players}`,
    gameId: () => `game-${++n}`,
    roundId: () => `round-${++n}`,
  };
}

const ME: PlayerRef = { roomCode: "SOLO01", playerId: "me" };

let store: InMemoryRoomStore;
let rooms: RoomService;
let games: GameService;
let random: RangeRandom;

function setup(difficulty: BotDifficulty, targetScore = 5): void {
  store = new InMemoryRoomStore();
  random = new RangeRandom();
  const ids = sequentialIds();
  rooms = new RoomService(store, ids);
  games = new GameService({
    store,
    dictionary: new InMemoryDictionary({
      en: ["BOOK", "BANK", "BACK", "BUSHWHACK", "CAT", "COAT", "BOLT"],
      ko: ["김밥"],
      frequent: { en: ["BACK", "BUSHWHACK", "BOOK"] },
    }),
    scheduler: systemScheduler,
    random,
    ids,
    timing: DEFAULT_TIMING,
    onChange: () => undefined,
    reportError: (err) => {
      throw err;
    },
  });
  rooms.createRoom({ nickname: "나", mode: "EN", targetScore, hintEnabled: false, botDifficulty: difficulty });
}

function view(): GameView {
  const v = games.viewFor(ME.roomCode, ME.playerId);
  if (!v) throw new Error("게임 상태가 있어야 합니다.");
  return v;
}

/** 내가 앞 글자를 고르고 3초를 넘긴다. AI 쪽 글자는 RangeRandom.letterIndex 로 정해진다. */
function playFront(letter: string): GameView {
  const current = view();
  games.submitLetter(ME, { gameId: current.gameId, roundId: current.roundId, letter });
  vi.advanceTimersByTime(letterMs);
  return view();
}

function submitWord(word: string): GameView {
  const current = view();
  return games.submitWord(ME, { gameId: current.gameId, roundId: current.roundId, word });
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

/** 어려움 AI 가 정답을 내는 시점 (단어 입력 시작부터) */
const hardWordAt = Math.floor(wordMs * BOT_PROFILES.HARD.wordAt.min);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-23T00:00:00Z"));
  setup("HARD");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("혼자 연습하기 방", () => {
  it("AI 가 게스트 자리에 준비된 상태로 앉아 있어 바로 시작할 수 있다", () => {
    const room = rooms.snapshot("SOLO01");
    expect(room?.botDifficulty).toBe("HARD");
    expect(room?.players).toHaveLength(2);
    expect(room?.players[1]).toMatchObject({ isBot: true, ready: true, connected: true, nickname: "AI 어려움" });
    expect(room?.canStart).toBe(true);
  });

  it("다른 사람은 들어올 수 없다", () => {
    expectError(() => rooms.joinRoom({ roomCode: "SOLO01", nickname: "손님" }), "ROOM_FULL");
  });

  it("AI 자리로 재접속할 수 없다", () => {
    expectError(
      () => rooms.resume({ roomCode: "SOLO01", playerId: "bot", reconnectToken: "token-2" }),
      "SESSION_INVALID",
    );
  });

  it("게임이 끝나도 AI 는 준비 상태로 남아 바로 다시 시작할 수 있다", () => {
    setup("HARD", 3);
    games.startGame(ME);
    games.handlePlayerLeaving(ME);
    expect(rooms.snapshot("SOLO01")?.canStart).toBe(true);
    expect(() => games.startGame(ME)).not.toThrow();
  });
});

describe("AI 상대", () => {
  it("글자 선택 중에는 잠시 뒤 '골랐어요'만 표시하고 글자는 숨긴다", () => {
    games.startGame(ME);
    expect(view().opponentLetterSubmitted).toBe(false);
    vi.advanceTimersByTime(Math.floor(letterMs * BOT_PROFILES.HARD.letterAt.min));
    expect(view().opponentLetterSubmitted).toBe(true);
    expect(view().letters).toBeNull();
  });

  it("AI 쪽 글자는 단어가 있는 조합으로 정하고 무작위 표시를 하지 않는다", () => {
    games.startGame(ME);
    const revealed = playFront("B");
    expect(revealed.phase).toBe("WORD_INPUT");
    expect(revealed.letters).toEqual({ front: "B", back: "K", frontWasRandom: false, backWasRandom: false });
  });

  it("AI 의 글자 때문에 단어가 없는 조합이 되면 AI 글자만 다시 정한다", () => {
    games.startGame(ME);
    let calls = 0;
    // 처음엔 Z(단어 없음), 다음엔 K
    random.int = (max: number): number => {
      if (max === ENGLISH_LETTERS.length) return ENGLISH_LETTERS.indexOf(calls++ < 2 ? "Z" : "K");
      return max === 100 ? 99 : 0;
    };
    const revealed = playFront("B");
    expect(revealed.letters?.back).toBe("K");
    expect(revealed.letterRestart).toBeNull();
  });

  it("어려움: 정해진 시점에 가장 자주 쓰는 단어로 정답을 낸다", () => {
    games.startGame(ME);
    playFront("B");
    vi.advanceTimersByTime(hardWordAt - 1);
    expect(view().phase).toBe("WORD_INPUT");
    vi.advanceTimersByTime(1);

    const result = view();
    expect(result.phase).toBe("ROUND_RESULT");
    expect(result.lastResult).toMatchObject({ outcome: "WIN", winnerPlayerId: "bot", word: "BACK" });
    expect(result.scores).toEqual({ me: 0, bot: 1 });
  });

  it("내가 먼저 맞히면 AI 는 그 라운드에 답하지 않는다", () => {
    games.startGame(ME);
    playFront("B");
    submitWord("BOOK");
    vi.advanceTimersByTime(hardWordAt + resultMs - 1);
    expect(view().scores).toEqual({ me: 1, bot: 0 });
    expect(view().roundNumber).toBe(2);
  });

  it("AI 는 이번 게임에서 이미 정답으로 나온 단어를 내지 않는다", () => {
    games.startGame(ME);
    playFront("B");
    submitWord("BACK");
    vi.advanceTimersByTime(resultMs);
    // 2라운드: AI 가 앞 글자, 내가 뒤 글자. AI 글자는 B 로 정해지게 한다.
    random.letterIndex = ENGLISH_LETTERS.indexOf("B");
    const current = view();
    games.submitLetter(ME, { gameId: current.gameId, roundId: current.roundId, letter: "K" });
    vi.advanceTimersByTime(letterMs + hardWordAt);
    expect(view().lastResult).toMatchObject({ winnerPlayerId: "bot", word: "BUSHWHACK" });
  });

  it("어려움은 자주 쓰지 않는 단어도 안다", () => {
    games.startGame(ME);
    random.letterIndex = ENGLISH_LETTERS.indexOf("T");
    playFront("C");
    vi.advanceTimersByTime(hardWordAt);
    expect(view().lastResult).toMatchObject({ winnerPlayerId: "bot", word: "CAT" });
  });

  it("쉬움은 자주 쓰는 단어만 알아서, 그런 단어가 없는 조합에서는 답하지 못한다", () => {
    setup("EASY");
    games.startGame(ME);
    random.letterIndex = ENGLISH_LETTERS.indexOf("T");
    playFront("C");
    vi.advanceTimersByTime(wordMs);
    expect(view().lastResult).toMatchObject({ outcome: "DRAW", winnerPlayerId: null });
  });

  it("쉬움은 어려움보다 늦게 답한다", () => {
    setup("EASY");
    games.startGame(ME);
    playFront("B");
    vi.advanceTimersByTime(Math.floor(wordMs * BOT_PROFILES.EASY.wordAt.min) - 1);
    expect(view().phase).toBe("WORD_INPUT");
    vi.advanceTimersByTime(1);
    expect(view().lastResult).toMatchObject({ winnerPlayerId: "bot", word: "BACK" });
  });

  it("놓치는 라운드에는 30초가 지나도록 답하지 않는다", () => {
    setup("NORMAL");
    random.missRoll = 0;
    games.startGame(ME);
    playFront("B");
    vi.advanceTimersByTime(wordMs);
    expect(view().lastResult).toMatchObject({ outcome: "DRAW" });
  });

  it("게임이 멈춘 동안에는 답하지 않고, 재개하면 남은 시간이 지난 뒤 답한다", () => {
    games.startGame(ME);
    playFront("B");
    vi.advanceTimersByTime(1000);
    games.pause("SOLO01");
    vi.advanceTimersByTime(wordMs);
    expect(view().phase).toBe("WORD_INPUT");

    games.resume("SOLO01");
    vi.advanceTimersByTime(hardWordAt - 1000 - 1);
    expect(view().phase).toBe("WORD_INPUT");
    vi.advanceTimersByTime(1);
    expect(view().lastResult).toMatchObject({ winnerPlayerId: "bot" });
  });

  it("AI 가 목표 점수에 먼저 도달하면 AI 의 승리로 끝난다", () => {
    setup("HARD", 3);
    games.startGame(ME);
    // 1·3라운드는 내가 앞(B), 2라운드는 AI 가 앞(B). 단어가 겹치지 않도록 매번 B…K 조합을 만든다.
    for (let round = 1; round <= 3; round += 1) {
      const current = view();
      if (current.myRole === "FRONT") {
        random.letterIndex = ENGLISH_LETTERS.indexOf("K");
        games.submitLetter(ME, { gameId: current.gameId, roundId: current.roundId, letter: "B" });
      } else {
        random.letterIndex = ENGLISH_LETTERS.indexOf("B");
        games.submitLetter(ME, { gameId: current.gameId, roundId: current.roundId, letter: "K" });
      }
      vi.advanceTimersByTime(letterMs + hardWordAt);
      if (round < 3) vi.advanceTimersByTime(resultMs);
    }
    const final = view();
    expect(final.phase).toBe("FINISHED");
    expect(final.final).toMatchObject({ winnerPlayerId: "bot", reason: "TARGET_SCORE" });
  });
});
