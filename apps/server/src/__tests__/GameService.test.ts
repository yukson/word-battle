// apps/server/src/__tests__/GameService.test.ts

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ENGLISH_LETTERS,
  HANGUL_CHOSEONG,
  MAX_CONSECUTIVE_DRAWS,
  MAX_LETTER_REDRAWS,
  MAX_VOID_RESTARTS,
  type GameMode,
  type GameView,
} from "@word-battle/shared";
import { DEFAULT_TIMING, GameService } from "../application/GameService";
import { RoomService, type PlayerRef } from "../application/RoomService";
import { DomainError } from "../domain/errors";
import { systemScheduler, type RandomSource } from "../infra/clock";
import { InMemoryDictionary } from "../infra/dictionary/InMemoryDictionary";
import type { IdGenerator } from "../infra/ids";
import { InMemoryRoomStore } from "../infra/store/InMemoryRoomStore";

const { letterMs, wordMs, resultMs, hintAfterMs } = DEFAULT_TIMING;

/** 정해진 순서로 값을 돌려주는 난수. 값이 떨어지면 마지막 값을 반복한다. */
class QueueRandom implements RandomSource {
  private values: number[] = [];
  push(...values: number[]): void {
    this.values.push(...values);
  }
  int(maxExclusive: number): number {
    const value = this.values.length > 1 ? (this.values.shift() as number) : (this.values[0] ?? 0);
    return value % maxExclusive;
  }
}

const en = (letter: string): number => ENGLISH_LETTERS.indexOf(letter);
const ko = (letter: string): number => HANGUL_CHOSEONG.indexOf(letter);

function sequentialIds(): IdGenerator {
  let n = 0;
  return {
    roomCode: () => "ROOM01",
    playerId: () => (n++ === 0 ? "host" : "guest"),
    reconnectToken: () => "token",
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

const HOST: PlayerRef = { roomCode: "ROOM01", playerId: "host" };
const GUEST: PlayerRef = { roomCode: "ROOM01", playerId: "guest" };

let store: InMemoryRoomStore;
let rooms: RoomService;
let games: GameService;
let random: QueueRandom;
let changes: number;

function setup(mode: GameMode = "EN", targetScore = 5, hintEnabled = false): void {
  store = new InMemoryRoomStore();
  random = new QueueRandom();
  changes = 0;
  const ids = sequentialIds();
  rooms = new RoomService(store, ids);
  games = new GameService({
    store,
    dictionary: new InMemoryDictionary({
      en: ["BOOK", "BANK", "BACK", "BUSHWHACK", "CAT", "COAT", "DOG", "A"],
      ko: ["김밥", "가방", "국밥", "나무", "가구", "상추"],
      frequent: { en: ["BACK", "BUSHWHACK", "BOOK"] },
    }),
    scheduler: systemScheduler,
    random,
    ids,
    timing: DEFAULT_TIMING,
    onChange: () => {
      changes += 1;
    },
    reportError: (err) => {
      throw err;
    },
  });
  rooms.createRoom({ nickname: "방장", mode, targetScore, hintEnabled });
  rooms.joinRoom({ roomCode: "ROOM01", nickname: "손님" });
  rooms.setGuestReady(GUEST, true);
}

function view(ref: PlayerRef): GameView {
  const v = games.viewFor(ref.roomCode, ref.playerId);
  if (!v) throw new Error("게임 상태가 있어야 합니다.");
  return v;
}

/** 현재 라운드의 앞·뒤 담당이 각자 글자를 내고 3초를 넘긴다. */
function playLetters(front: string, back: string): GameView {
  const current = view(HOST);
  const frontRef = current.frontPlayerId === "host" ? HOST : GUEST;
  const backRef = frontRef === HOST ? GUEST : HOST;
  const ids = { gameId: current.gameId, roundId: current.roundId };
  games.submitLetter(frontRef, { ...ids, letter: front });
  games.submitLetter(backRef, { ...ids, letter: back });
  vi.advanceTimersByTime(letterMs);
  return view(HOST);
}

function submitWord(ref: PlayerRef, word: string): GameView {
  const current = view(ref);
  return games.submitWord(ref, { gameId: current.gameId, roundId: current.roundId, word });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-23T00:00:00Z"));
  setup();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("게임 시작", () => {
  it("방장만 시작할 수 있다", () => {
    expectError(() => games.startGame(GUEST), "NOT_ALLOWED");
  });

  it("게스트가 준비하지 않았으면 시작할 수 없다", () => {
    rooms.setGuestReady(GUEST, false);
    expectError(() => games.startGame(HOST), "NOT_ALLOWED");
  });

  it("첫 라운드는 방장이 앞 글자를 맡고 3초짜리 글자 선택으로 시작한다", () => {
    const started = games.startGame(HOST);
    expect(started.roundNumber).toBe(1);
    expect(started.phase).toBe("LETTER_INPUT");
    expect(started.myRole).toBe("FRONT");
    expect(view(GUEST).myRole).toBe("BACK");
    expect(started.phaseEndsAt).toBe(Date.now() + letterMs);
    expect(started.scores).toEqual({ host: 0, guest: 0 });
    expect(rooms.snapshot("ROOM01")?.status).toBe("PLAYING");
    // 재대결을 위해 게스트의 준비 상태는 풀린다.
    expect(rooms.snapshot("ROOM01")?.players[1]?.ready).toBe(false);
  });

  it("게임 중에는 새 플레이어가 들어올 수 없다", () => {
    games.startGame(HOST);
    expectError(() => rooms.joinRoom({ roomCode: "ROOM01", nickname: "세번째" }), "ROOM_ALREADY_STARTED");
  });
});

describe("글자 선택", () => {
  beforeEach(() => {
    games.startGame(HOST);
  });

  it("상대가 고른 글자는 공개 전까지 보이지 않고, 냈는지만 보인다", () => {
    const { gameId, roundId } = view(HOST);
    games.submitLetter(HOST, { gameId, roundId, letter: "b" });

    const hostView = view(HOST);
    const guestView = view(GUEST);
    expect(hostView.myLetter).toBe("B");
    expect(guestView.myLetter).toBeNull();
    expect(guestView.opponentLetterSubmitted).toBe(true);
    expect(guestView.letters).toBeNull();
    expect(JSON.stringify(guestView)).not.toContain('"B"');
  });

  it("둘 다 일찍 내도 3초를 다 채운 뒤에 공개한다", () => {
    const { gameId, roundId } = view(HOST);
    games.submitLetter(HOST, { gameId, roundId, letter: "B" });
    games.submitLetter(GUEST, { gameId, roundId, letter: "K" });

    vi.advanceTimersByTime(letterMs - 1);
    expect(view(HOST).phase).toBe("LETTER_INPUT");

    vi.advanceTimersByTime(1);
    const revealed = view(GUEST);
    expect(revealed.phase).toBe("WORD_INPUT");
    expect(revealed.letters).toEqual({ front: "B", back: "K", frontWasRandom: false, backWasRandom: false });
    expect(revealed.phaseEndsAt).toBe(Date.now() + wordMs);
  });

  it("이미 낸 글자는 바꿀 수 없다", () => {
    const { gameId, roundId } = view(HOST);
    games.submitLetter(HOST, { gameId, roundId, letter: "B" });
    expectError(() => games.submitLetter(HOST, { gameId, roundId, letter: "C" }), "LETTER_ALREADY_SUBMITTED");
  });

  it("모드에 맞지 않는 글자는 거부한다", () => {
    const { gameId, roundId } = view(HOST);
    for (const letter of ["", "AB", "ㄱ", "1"]) {
      expectError(() => games.submitLetter(HOST, { gameId, roundId, letter }), "LETTER_INVALID");
    }
  });

  it("지난 라운드나 다른 게임에 대한 요청은 거부한다", () => {
    const { gameId } = view(HOST);
    expectError(() => games.submitLetter(HOST, { gameId, roundId: "old", letter: "B" }), "STALE_REQUEST");
    expectError(() => games.submitLetter(HOST, { gameId: "old", roundId: "x", letter: "B" }), "STALE_REQUEST");
  });

  it("한 명만 내면 나머지 글자는 단어가 있는 조합이 되도록 무작위로 정한다", () => {
    const { gameId, roundId } = view(HOST);
    games.submitLetter(HOST, { gameId, roundId, letter: "B" });
    // 처음 뽑힌 Z 는 B→Z 단어가 없으므로 다시 뽑고, K 에서 성공한다.
    random.push(en("Z"), en("K"));
    vi.advanceTimersByTime(letterMs);
    expect(view(HOST).letters).toEqual({ front: "B", back: "K", frontWasRandom: false, backWasRandom: true });
  });

  it("둘 다 안 내면 두 글자 모두 무작위로 정한다", () => {
    random.push(en("C"), en("T"));
    vi.advanceTimersByTime(letterMs);
    expect(view(HOST).letters).toEqual({ front: "C", back: "T", frontWasRandom: true, backWasRandom: true });
  });

  it("재추첨을 상한까지 해도 단어가 없으면 라운드를 건너뛴다", () => {
    const { gameId, roundId } = view(HOST);
    games.submitLetter(HOST, { gameId, roundId, letter: "Z" }); // Z 로 시작하는 단어가 없다
    random.push(en("A"));
    vi.advanceTimersByTime(letterMs);

    const skipped = view(HOST);
    expect(skipped.phase).toBe("ROUND_RESULT");
    expect(skipped.lastResult?.outcome).toBe("SKIPPED");
    expect(skipped.consecutiveDraws).toBe(0);
    expect(MAX_LETTER_REDRAWS).toBe(10);
  });

  it("직접 고른 두 글자에 단어가 없으면 같은 라운드에서 글자를 다시 고른다", () => {
    const first = playLetters("Z", "Q");
    expect(first.phase).toBe("LETTER_INPUT");
    expect(first.roundNumber).toBe(1);
    expect(first.letterRestart).toBe("NO_WORD_FOR_CHOSEN_LETTERS");
    expect(first.myLetter).toBeNull();
    expect(first.roundId).toBe(view(GUEST).roundId);

    const second = playLetters("B", "K");
    expect(second.phase).toBe("WORD_INPUT");
    expect(second.letterRestart).toBeNull();
  });

  it("직접 고른 조합이 계속 무효면 상한을 넘긴 뒤 라운드를 건너뛴다", () => {
    for (let i = 0; i < MAX_VOID_RESTARTS; i += 1) {
      expect(playLetters("Z", "Q").phase).toBe("LETTER_INPUT");
    }
    const final = playLetters("Z", "Q");
    expect(final.phase).toBe("ROUND_RESULT");
    expect(final.lastResult?.outcome).toBe("SKIPPED");
  });
});

describe("단어 대결", () => {
  beforeEach(() => {
    games.startGame(HOST);
    playLetters("B", "K");
  });

  it("조건에 맞는 사전 단어를 먼저 낸 사람이 1점을 얻는다", () => {
    const after = submitWord(GUEST, " book ");
    expect(after.phase).toBe("ROUND_RESULT");
    expect(after.scores).toEqual({ host: 0, guest: 1 });
    expect(after.lastResult).toMatchObject({ outcome: "WIN", winnerPlayerId: "guest", word: "BOOK", frontLetter: "B", backLetter: "K" });
    expect(after.phaseEndsAt).toBe(Date.now() + resultMs);
  });

  it("승자가 정해진 뒤 들어온 제출은 거부된다 (승자는 한 명)", () => {
    submitWord(GUEST, "BOOK");
    expectError(() => submitWord(HOST, "BANK"), "NOT_ALLOWED");
    expect(view(HOST).scores).toEqual({ host: 0, guest: 1 });
  });

  it("오답 종류마다 다른 오류를 주고, 다시 낼 수 있다", () => {
    expectError(() => submitWord(HOST, ""), "WORD_INVALID");
    expectError(() => submitWord(HOST, "BO OK"), "WORD_INVALID");
    expectError(() => submitWord(HOST, "BOAT"), "WORD_LETTER_MISMATCH");
    expectError(() => submitWord(HOST, "BLINK"), "WORD_NOT_IN_DICTIONARY");
    expect(view(GUEST).opponentAttempts).toBe(4);
    expect(view(HOST).scores).toEqual({ host: 0, guest: 0 });

    expect(submitWord(HOST, "BANK").scores).toEqual({ host: 1, guest: 0 });
  });

  it("한 글자 단어는 인정하지 않는다", () => {
    expectError(() => submitWord(HOST, "B"), "WORD_INVALID");
  });

  it("마감 시각이 지난 제출은 거부한다", () => {
    vi.advanceTimersByTime(wordMs - 1);
    vi.setSystemTime(Date.now() + 2); // 타이머보다 요청이 먼저 처리되는 경우
    expectError(() => submitWord(HOST, "BOOK"), "TIME_UP");
  });

  it("30초 안에 정답이 없으면 무승부이고 점수는 그대로다", () => {
    vi.advanceTimersByTime(wordMs);
    const draw = view(HOST);
    expect(draw.phase).toBe("ROUND_RESULT");
    expect(draw.lastResult?.outcome).toBe("DRAW");
    expect(draw.scores).toEqual({ host: 0, guest: 0 });
    expect(draw.consecutiveDraws).toBe(1);
  });

  it("무승부면 자주 쓰는 단어부터 정답 예시 3개를 보여 준다", () => {
    vi.advanceTimersByTime(wordMs);
    expect(view(GUEST).lastResult?.exampleWords).toEqual(["BACK", "BUSHWHACK", "BOOK"]);
  });

  it("정답이 나온 라운드에는 예시를 보내지 않는다", () => {
    expect(submitWord(HOST, "BOOK").lastResult?.exampleWords).toEqual([]);
  });

  it("예시에서 이미 정답으로 쓰인 단어는 뺀다", () => {
    submitWord(HOST, "BOOK");
    vi.advanceTimersByTime(resultMs);
    playLetters("B", "K");
    vi.advanceTimersByTime(wordMs);
    // 빈도 목록에 없는 BANK 는 빈도 순위가 있는 단어 뒤에 온다.
    expect(view(HOST).lastResult?.exampleWords).toEqual(["BACK", "BUSHWHACK", "BANK"]);
  });

  it("결과를 5초 보여 준 뒤 역할을 바꿔 다음 라운드를 시작한다", () => {
    submitWord(HOST, "BOOK");
    vi.advanceTimersByTime(resultMs - 1);
    expect(view(HOST).phase).toBe("ROUND_RESULT");
    vi.advanceTimersByTime(1);

    const next = view(HOST);
    expect(next.roundNumber).toBe(2);
    expect(next.phase).toBe("LETTER_INPUT");
    expect(next.myRole).toBe("BACK");
    expect(view(GUEST).myRole).toBe("FRONT");
    expect(next.lastResult?.word).toBe("BOOK");
  });

  it("한 번 정답으로 쓰인 단어는 같은 게임에서 다시 인정되지 않는다", () => {
    submitWord(HOST, "BOOK");
    vi.advanceTimersByTime(resultMs);
    playLetters("B", "K");
    expectError(() => submitWord(GUEST, "book"), "WORD_ALREADY_USED");
    expect(submitWord(GUEST, "BACK").scores).toEqual({ host: 1, guest: 1 });
  });

  it("정답 뒤에 1라운드의 30초 타이머가 다음 라운드를 끝내 버리지 않는다", () => {
    const wordPhaseStartedAt = Date.now();
    submitWord(HOST, "BOOK");
    vi.advanceTimersByTime(resultMs);
    playLetters("B", "K");
    expect(view(HOST).roundNumber).toBe(2);
    expect(view(HOST).phase).toBe("WORD_INPUT");

    // 1라운드 단어 입력이 시작된 지 30초가 되는 시점까지 진행한다.
    vi.advanceTimersByTime(wordPhaseStartedAt + wordMs - Date.now());
    const round2 = view(HOST);
    expect(round2.roundNumber).toBe(2);
    expect(round2.phase).toBe("WORD_INPUT");
    expect(round2.lastResult?.roundNumber).toBe(1);
  });
});

describe("힌트", () => {
  beforeEach(() => {
    setup("EN", 5, true);
    games.startGame(HOST);
  });

  it("힌트를 끈 방에서는 자주 쓰는 단어가 없는 조합이어도 힌트가 없다", () => {
    setup("EN", 5, false);
    games.startGame(HOST);
    playLetters("C", "T");
    vi.advanceTimersByTime(hintAfterMs + 1000);
    expect(view(HOST).hintWord).toBeNull();
  });

  it("자주 쓰는 단어가 있는 조합이면 15초가 지나도 힌트가 없다", () => {
    playLetters("B", "K");
    vi.advanceTimersByTime(hintAfterMs + 1000);
    expect(view(HOST).hintWord).toBeNull();
  });

  it("자주 쓰는 단어가 없는 조합이면 15초 뒤 두 사람 모두에게 정답 하나를 보여 준다", () => {
    playLetters("C", "T");
    vi.advanceTimersByTime(hintAfterMs - 1);
    expect(view(HOST).hintWord).toBeNull();

    const before = changes;
    vi.advanceTimersByTime(1);
    expect(view(HOST).hintWord).toBe("CAT");
    expect(view(GUEST).hintWord).toBe("CAT");
    expect(changes).toBeGreaterThan(before);
    expect(view(HOST).phase).toBe("WORD_INPUT");
  });

  it("힌트 단어를 그대로 내도 정답으로 인정하고, 결과 화면에서는 힌트를 지운다", () => {
    playLetters("C", "T");
    vi.advanceTimersByTime(hintAfterMs);
    const after = submitWord(GUEST, "cat");
    expect(after.scores).toEqual({ host: 0, guest: 1 });
    expect(after.hintWord).toBeNull();
  });

  it("힌트가 나와도 30초가 되면 무승부로 끝난다", () => {
    playLetters("C", "T");
    vi.advanceTimersByTime(wordMs - 1);
    expect(view(HOST).phase).toBe("WORD_INPUT");
    vi.advanceTimersByTime(1);
    expect(view(HOST).lastResult?.outcome).toBe("DRAW");
  });

  it("자주 쓰는 단어가 모두 정답으로 쓰였으면 남은 단어로 힌트를 준다", () => {
    for (const word of ["BACK", "BUSHWHACK", "BOOK"]) {
      playLetters("B", "K");
      submitWord(HOST, word);
      vi.advanceTimersByTime(resultMs);
    }
    playLetters("B", "K");
    vi.advanceTimersByTime(hintAfterMs);
    expect(view(HOST).hintWord).toBe("BANK");
  });

  it("힌트 전에 멈추면 재개한 뒤 남은 시간만큼 지나야 힌트가 나온다", () => {
    playLetters("C", "T");
    vi.advanceTimersByTime(10_000);
    games.pause("ROOM01");
    vi.advanceTimersByTime(20_000);
    expect(view(HOST).hintWord).toBeNull();

    games.resume("ROOM01");
    vi.advanceTimersByTime(hintAfterMs - 10_000 - 1);
    expect(view(HOST).hintWord).toBeNull();
    vi.advanceTimersByTime(1);
    expect(view(HOST).hintWord).toBe("CAT");

    vi.advanceTimersByTime(wordMs - hintAfterMs);
    expect(view(HOST).lastResult?.outcome).toBe("DRAW");
  });
});

describe("게임 종료", () => {
  it("목표 점수에 먼저 도달하면 게임이 끝나고 방은 재대결을 기다린다", () => {
    setup("EN", 3);
    games.startGame(HOST);
    const words = ["BOOK", "BANK", "BACK"];
    for (const word of words) {
      playLetters("B", "K");
      submitWord(HOST, word);
      if (word !== "BACK") vi.advanceTimersByTime(resultMs);
    }

    const finished = view(GUEST);
    expect(finished.phase).toBe("FINISHED");
    expect(finished.phaseEndsAt).toBeNull();
    expect(finished.final).toEqual({ winnerPlayerId: "host", reason: "TARGET_SCORE", totalRounds: 3 });
    expect(rooms.snapshot("ROOM01")?.status).toBe("FINISHED");

    // 남은 타이머가 없어야 한다.
    vi.advanceTimersByTime(60_000);
    expect(view(HOST).phase).toBe("FINISHED");

    // 재대결: 게스트가 다시 준비하면 방장이 새 게임을 시작할 수 있고 점수·사용 단어가 초기화된다.
    expectError(() => games.startGame(HOST), "NOT_ALLOWED");
    rooms.setGuestReady(GUEST, true);
    const rematch = games.startGame(HOST);
    expect(rematch.gameId).not.toBe(finished.gameId);
    expect(rematch.scores).toEqual({ host: 0, guest: 0 });
    expect(rematch.roundNumber).toBe(1);
    expect(rematch.myRole).toBe("FRONT");
    playLetters("B", "K");
    expect(submitWord(GUEST, "BOOK").scores).toEqual({ host: 0, guest: 1 });
  });

  it(`무승부가 ${MAX_CONSECUTIVE_DRAWS}번 이어지면 점수가 높은 쪽이 이긴다`, () => {
    games.startGame(HOST);
    playLetters("B", "K");
    submitWord(GUEST, "BOOK");
    vi.advanceTimersByTime(resultMs);

    for (let i = 0; i < MAX_CONSECUTIVE_DRAWS; i += 1) {
      playLetters("C", "T");
      vi.advanceTimersByTime(wordMs);
      if (i < MAX_CONSECUTIVE_DRAWS - 1) {
        expect(view(HOST).phase).toBe("ROUND_RESULT");
        vi.advanceTimersByTime(resultMs);
      }
    }

    const finished = view(HOST);
    expect(finished.phase).toBe("FINISHED");
    expect(finished.final).toEqual({ winnerPlayerId: "guest", reason: "CONSECUTIVE_DRAWS", totalRounds: 6 });
  });

  it("연속 무승부로 끝났을 때 동점이면 승자가 없다", () => {
    games.startGame(HOST);
    for (let i = 0; i < MAX_CONSECUTIVE_DRAWS; i += 1) {
      playLetters("C", "T");
      vi.advanceTimersByTime(wordMs + resultMs);
    }
    expect(view(HOST).final).toEqual({ winnerPlayerId: null, reason: "CONSECUTIVE_DRAWS", totalRounds: 5 });
  });

  it("승리하면 연속 무승부 횟수가 초기화된다", () => {
    games.startGame(HOST);
    playLetters("C", "T");
    vi.advanceTimersByTime(wordMs + resultMs);
    expect(view(HOST).consecutiveDraws).toBe(1);
    playLetters("B", "K");
    expect(submitWord(HOST, "BOOK").consecutiveDraws).toBe(0);
  });

  it("게임 중 게스트가 나가면 남은 방장이 이기고, 방장은 새 상대를 기다린다", () => {
    games.startGame(HOST);
    playLetters("B", "K");
    games.handlePlayerLeaving(GUEST);
    rooms.leaveRoom(GUEST);

    const hostView = view(HOST);
    expect(hostView.final).toEqual({ winnerPlayerId: "host", reason: "OPPONENT_LEFT", totalRounds: 0 });
    expect(rooms.snapshot("ROOM01")?.status).toBe("WAITING");
    vi.advanceTimersByTime(60_000);
    expect(view(HOST).phase).toBe("FINISHED");

    const rejoin = rooms.joinRoom({ roomCode: "ROOM01", nickname: "새손님" });
    expect(rejoin.room.players).toHaveLength(2);
  });

  it("게임 중 방장이 나가면 남은 게스트가 이기고, 타이머가 정리된 뒤 방이 닫힌다", () => {
    games.startGame(HOST);
    const before = changes;
    expect(games.handlePlayerLeaving(HOST)).toBe(true);
    expect(view(GUEST).final).toEqual({ winnerPlayerId: "guest", reason: "OPPONENT_LEFT", totalRounds: 0 });
    rooms.leaveRoom(HOST);
    vi.advanceTimersByTime(60_000);
    expect(changes).toBe(before);
    expect(store.has("ROOM01")).toBe(false);
  });

  it("게임이 없거나 이미 끝났으면 나가도 아무 일도 일어나지 않는다", () => {
    expect(games.handlePlayerLeaving(GUEST)).toBe(false);
  });
});

describe("한글 모드", () => {
  it("자음 모드: ㄱ → ㅂ 에 김밥", () => {
    setup("KO_CONSONANT");
    games.startGame(HOST);
    expect(playLetters("ㄱ", "ㅂ").letters).toMatchObject({ front: "ㄱ", back: "ㅂ" });
    expectError(() => submitWord(GUEST, "가구"), "WORD_LETTER_MISMATCH");
    expect(submitWord(GUEST, "김밥").lastResult?.word).toBe("김밥");
  });

  it("모음 모드: ㅏ → ㅜ 에 분리된 자모로 입력한 나무도 인정", () => {
    setup("KO_VOWEL");
    games.startGame(HOST);
    playLetters("ㅏ", "ㅜ");
    expect(submitWord(HOST, "나무".normalize("NFD")).lastResult?.word).toBe("나무");
  });

  it("자음 모드에서 모음을 고르면 거부한다", () => {
    setup("KO_CONSONANT");
    games.startGame(HOST);
    const { gameId, roundId } = view(HOST);
    expectError(() => games.submitLetter(HOST, { gameId, roundId, letter: "ㅏ" }), "LETTER_INVALID");
    random.push(ko("ㄱ"), ko("ㅂ"));
    vi.advanceTimersByTime(letterMs);
    expect(view(HOST).letters).toMatchObject({ front: "ㄱ", back: "ㅂ" });
  });
});
