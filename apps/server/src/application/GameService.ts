// apps/server/src/application/GameService.ts

import {
  DRAW_EXAMPLE_WORD_COUNT,
  ERROR_CODES,
  HINT_AFTER_MS,
  LETTER_PHASE_MS,
  MAX_CONSECUTIVE_DRAWS,
  MIN_WORD_LENGTH,
  MAX_LETTER_REDRAWS,
  MAX_VOID_RESTARTS,
  RESULT_PHASE_MS,
  WORD_PHASE_MS,
  lettersFor,
  matchesLetters,
  normalizeLetter,
  normalizeWord,
  wordLength,
  type ErrorCode,
  type GameFinalView,
  type GameMode,
  type GameView,
  type LetterSubmitInput,
  type RevealedLetters,
  type RoundOutcome,
  type WordSubmitInput,
} from "@word-battle/shared";
import type { Dictionary } from "../domain/dictionary/Dictionary";
import { BOT_PROFILES } from "../domain/game/bot";
import { DomainError } from "../domain/errors";
import type { Game, Round } from "../domain/game/types";
import { canStart, findPlayer, isBot, isHost, type Room } from "../domain/room/room";
import type { RandomSource, Scheduler } from "../infra/clock";
import type { IdGenerator } from "../infra/ids";
import type { RoomStore } from "../infra/store/RoomStore";
import type { PlayerRef } from "./RoomService";

export interface GameTiming {
  letterMs: number;
  wordMs: number;
  resultMs: number;
  /** 단어 입력이 시작된 뒤 힌트를 보여 주기까지의 시간 */
  hintAfterMs: number;
}

export const DEFAULT_TIMING: GameTiming = {
  letterMs: LETTER_PHASE_MS,
  wordMs: WORD_PHASE_MS,
  resultMs: RESULT_PHASE_MS,
  hintAfterMs: HINT_AFTER_MS,
};

export interface GameServiceDeps {
  store: RoomStore;
  dictionary: Dictionary;
  scheduler: Scheduler;
  random: RandomSource;
  ids: IdGenerator;
  timing: GameTiming;
  /** 방의 게임 상태가 바뀌었을 때 호출된다 (전송 계층이 플레이어별 상태를 보낸다). */
  onChange: (roomCode: string) => void;
  /** 타이머 안에서 생긴 예기치 못한 오류를 기록한다. */
  reportError: (err: unknown, context: string) => void;
}

const LETTER_INVALID_MESSAGE: Record<GameMode, string> = {
  EN: "알파벳 한 글자를 골라 주세요.",
  KO_CONSONANT: "한글 자음 한 글자를 골라 주세요.",
  KO_VOWEL: "한글 모음 한 글자를 골라 주세요.",
};

const WORD_INVALID_MESSAGE: Record<GameMode, string> = {
  EN: "영어 알파벳으로만 된 단어를 입력해 주세요.",
  KO_CONSONANT: "띄어쓰기 없이 완성된 한글로만 입력해 주세요.",
  KO_VOWEL: "띄어쓰기 없이 완성된 한글로만 입력해 주세요.",
};

function letterMismatchMessage(mode: GameMode, letters: RevealedLetters): string {
  switch (mode) {
    case "EN":
      return `${letters.front}로 시작하고 ${letters.back}로 끝나는 단어여야 해요.`;
    case "KO_CONSONANT":
      return `첫 글자의 초성이 ${letters.front}, 마지막 글자의 초성이 ${letters.back}인 단어여야 해요.`;
    case "KO_VOWEL":
      return `첫 글자의 모음이 ${letters.front}, 마지막 글자의 모음이 ${letters.back}인 단어여야 해요.`;
  }
}

/**
 * 게임 진행(상태 머신). 모든 판정은 서버에서 한다 (기획서 §8.2).
 *
 * 라운드 흐름: LETTER_INPUT(3초, 항상 끝까지) → WORD_INPUT(30초) → ROUND_RESULT(5초) → 다음 라운드
 * Node.js 는 한 번에 하나의 핸들러만 실행하므로 제출 처리와 승자 확정은 원자적으로 일어난다.
 * 먼저 도착한 유효 단어가 이기고, 그 뒤의 제출은 단계가 바뀌어 거부된다 (기획서 §4.3).
 */
export class GameService {
  private readonly deps: GameServiceDeps;

  constructor(deps: GameServiceDeps) {
    this.deps = deps;
  }

  // ---- 명령 ---------------------------------------------------------------

  startGame(ref: PlayerRef): GameView {
    const room = this.requireRoomMember(ref);
    if (!isHost(room, ref.playerId)) {
      throw new DomainError(ERROR_CODES.NOT_ALLOWED, "방장만 게임을 시작할 수 있어요.");
    }
    if (!canStart(room)) {
      throw new DomainError(ERROR_CODES.NOT_ALLOWED, "아직 시작할 수 없어요. 상대가 들어와서 준비해야 해요.");
    }
    const guest = room.players.find((player) => !isHost(room, player.playerId));
    if (!guest) {
      throw new DomainError(ERROR_CODES.NOT_ALLOWED, "상대가 들어오면 시작할 수 있어요.");
    }

    if (room.game) {
      this.cancelTimer(room.game);
      this.cancelBotTimer(room.game);
    }

    // 첫 라운드는 방장이 앞 글자를 맡는다 (기획서 §2.2).
    const game: Game = {
      gameId: this.deps.ids.gameId(),
      status: "PLAYING",
      round: this.newRound(1, room.hostPlayerId, guest.playerId),
      scores: { [room.hostPlayerId]: 0, [guest.playerId]: 0 },
      usedWordKeys: new Set(),
      consecutiveDraws: 0,
      history: [],
      final: null,
      paused: null,
      timer: null,
      timerToken: 0,
      botTimer: null,
      botToken: 0,
    };

    room.game = game;
    room.status = "PLAYING";
    // 재대결하려면 게스트가 다시 준비해야 한다 (기획서 §6.3). AI 상대는 항상 준비 상태다.
    if (!isBot(room, guest.playerId)) guest.ready = false;
    room.version += 1;

    this.schedule(room, game, this.deps.timing.letterMs, () => this.endLetterPhase(room, game));
    this.planBotLetter(room, game);
    this.deps.onChange(room.roomCode);
    return this.buildView(room, game, ref.playerId);
  }

  submitLetter(ref: PlayerRef, input: LetterSubmitInput): GameView {
    const { room, game, round } = this.requireCurrentRound(ref, input.gameId, input.roundId);

    if (round.phase !== "LETTER_INPUT") {
      throw new DomainError(ERROR_CODES.NOT_ALLOWED, "지금은 글자를 고르는 시간이 아니에요.");
    }
    if (this.deps.scheduler.now() > round.phaseEndsAt) {
      throw new DomainError(ERROR_CODES.TIME_UP, "글자를 고르는 시간이 끝났어요.");
    }
    if (Object.hasOwn(round.letterSubmissions, ref.playerId)) {
      throw new DomainError(ERROR_CODES.LETTER_ALREADY_SUBMITTED, "이미 글자를 골랐어요. 바꿀 수 없어요.");
    }
    const letter = normalizeLetter(room.mode, input.letter);
    if (!letter) {
      throw new DomainError(ERROR_CODES.LETTER_INVALID, LETTER_INVALID_MESSAGE[room.mode]);
    }

    round.letterSubmissions[ref.playerId] = letter;
    this.deps.onChange(room.roomCode);
    return this.buildView(room, game, ref.playerId);
  }

  /** 단어 제출. 검증 순서는 기획서 §4.3 을 따른다. */
  submitWord(ref: PlayerRef, input: WordSubmitInput): GameView {
    const { room, game, round } = this.requireCurrentRound(ref, input.gameId, input.roundId);

    if (round.phase === "ROUND_RESULT") {
      throw new DomainError(ERROR_CODES.NOT_ALLOWED, "이번 라운드는 이미 끝났어요.");
    }
    if (round.phase !== "WORD_INPUT" || !round.letters) {
      throw new DomainError(ERROR_CODES.NOT_ALLOWED, "지금은 단어를 낼 수 있는 시간이 아니에요.");
    }
    if (this.deps.scheduler.now() > round.phaseEndsAt) {
      throw new DomainError(ERROR_CODES.TIME_UP, "단어를 내는 시간이 끝났어요.");
    }

    const normalized = normalizeWord(room.mode, input.word);
    if (!normalized.ok) {
      const message = normalized.reason === "EMPTY" ? "단어를 입력해 주세요." : WORD_INVALID_MESSAGE[room.mode];
      this.reject(room, round, ref.playerId, ERROR_CODES.WORD_INVALID, message);
    }
    const key = normalized.key;
    if (wordLength(key) < MIN_WORD_LENGTH) {
      this.reject(room, round, ref.playerId, ERROR_CODES.WORD_INVALID, `${MIN_WORD_LENGTH}글자 이상인 단어만 인정돼요.`);
    }

    if (!matchesLetters(room.mode, key, round.letters.front, round.letters.back)) {
      this.reject(room, round, ref.playerId, ERROR_CODES.WORD_LETTER_MISMATCH, letterMismatchMessage(room.mode, round.letters));
    }
    if (!this.deps.dictionary.has(room.mode, key)) {
      this.reject(room, round, ref.playerId, ERROR_CODES.WORD_NOT_IN_DICTIONARY, "사전에 없는 단어예요.");
    }
    if (game.usedWordKeys.has(key)) {
      this.reject(room, round, ref.playerId, ERROR_CODES.WORD_ALREADY_USED, "이번 게임에서 이미 정답으로 나온 단어예요.");
    }

    this.finishRound(room, game, "WIN", ref.playerId, key);
    this.deps.onChange(room.roomCode);
    return this.buildView(room, game, ref.playerId);
  }

  /**
   * 플레이어가 방을 나가기 직전에 호출한다.
   * 진행 중인 게임이 있으면 남아 있는 사람의 승리로 게임을 끝낸다.
   * 게임을 끝냈으면 true (호출한 쪽이 방이 닫히기 전에 결과를 알릴 수 있도록).
   */
  handlePlayerLeaving(ref: PlayerRef): boolean {
    const room = this.deps.store.get(ref.roomCode);
    const game = room?.game;
    if (!room || !game || game.status !== "PLAYING") return false;

    const remaining = Object.keys(game.scores).find((id) => id !== ref.playerId) ?? null;
    this.endGame(room, game, { winnerPlayerId: remaining, reason: "OPPONENT_LEFT" });
    return true;
  }

  // ---- 연결 끊김 (기획서 §5.2) ---------------------------------------------

  /** 누군가 연결이 끊기면 게임을 멈추고 현재 단계의 남은 시간을 보관한다. */
  pause(roomCode: string): boolean {
    const room = this.deps.store.get(roomCode);
    const game = room?.game;
    if (!room || !game || game.status !== "PLAYING" || game.paused) return false;

    const now = this.deps.scheduler.now();
    const remainingMs = Math.max(0, game.round.phaseEndsAt - now);
    const botActAt = game.round.botActAt;
    this.cancelTimer(game);
    this.cancelBotTimer(game);
    game.paused = { remainingMs, botRemainingMs: botActAt === null ? null : Math.max(0, botActAt - now) };
    return true;
  }

  /** 모두 돌아오면 멈췄던 단계를 남은 시간부터 다시 진행한다. */
  resume(roomCode: string): boolean {
    const room = this.deps.store.get(roomCode);
    const game = room?.game;
    if (!room || !game || game.status !== "PLAYING" || !game.paused) return false;

    const { remainingMs, botRemainingMs } = game.paused;
    game.paused = null;
    const now = this.deps.scheduler.now();
    game.round.phaseEndsAt = now + remainingMs;
    if (botRemainingMs !== null) {
      // AI 도 멈췄던 시점부터 남은 시간만큼 지난 뒤에 행동한다.
      game.round.botActAt = now + botRemainingMs;
      this.armBot(room, game);
    }
    if (game.round.phase === "WORD_INPUT") {
      // 힌트가 아직 안 나왔으면 힌트 시점부터 다시 예약한다.
      this.scheduleWordPhase(room, game);
    } else {
      this.schedule(room, game, remainingMs, () => this.continuePhase(room, game));
    }
    return true;
  }

  /** 재접속 시간이 지난 플레이어의 상대를 승자로 게임을 끝낸다. */
  forfeit(roomCode: string, winnerPlayerId: string): boolean {
    const room = this.deps.store.get(roomCode);
    const game = room?.game;
    if (!room || !game || game.status !== "PLAYING") return false;
    game.paused = null;
    this.endGame(room, game, { winnerPlayerId, reason: "OPPONENT_DISCONNECTED" });
    return true;
  }

  /** 두 사람 모두 돌아오지 않은 게임: 승부 없이 정리한다. */
  abandon(roomCode: string): void {
    const room = this.deps.store.get(roomCode);
    const game = room?.game;
    if (!room || !game || game.status !== "PLAYING") return;
    game.paused = null;
    this.endGame(room, game, { winnerPlayerId: null, reason: "OPPONENT_DISCONNECTED" });
  }

  // ---- 조회 ---------------------------------------------------------------

  /** 플레이어 한 명에게 보낼 게임 상태. 게임이 없거나 그 플레이어가 게임 참가자가 아니면 null. */
  viewFor(roomCode: string, playerId: string): GameView | null {
    const room = this.deps.store.get(roomCode);
    const game = room?.game;
    if (!room || !game || !Object.hasOwn(game.scores, playerId)) return null;
    return this.buildView(room, game, playerId);
  }

  // ---- 단계 전환 ----------------------------------------------------------

  /** 3초가 끝나면: 빈 글자를 무작위로 채우고, 단어가 있는 조합인지 확인한 뒤 공개한다. */
  private endLetterPhase(room: Room, game: Game): void {
    const round = game.round;
    const pool = lettersFor(room.mode);
    const pick = (): string => pool[this.deps.random.int(pool.length)] as string;

    // AI 상대는 "골랐어요" 표시만 하고, 실제 글자는 단어가 있는 조합이 되도록 여기서 정한다.
    // 그래서 AI 의 글자는 직접 고른 글자로 치지 않되, 화면에는 무작위 글자로 표시하지 않는다.
    const botId = room.bot?.playerId ?? null;
    const chosen = (playerId: string): string | null =>
      playerId === botId ? null : (round.letterSubmissions[playerId] ?? null);
    const chosenFront = chosen(round.frontPlayerId);
    const chosenBack = chosen(round.backPlayerId);

    if (chosenFront !== null && chosenBack !== null) {
      if (this.hasAvailableWord(room, game, chosenFront, chosenBack)) {
        this.reveal(room, game, { front: chosenFront, back: chosenBack, frontWasRandom: false, backWasRandom: false });
        return;
      }
      // 두 사람이 직접 고른 조합에 단어가 없으면 이번 라운드의 글자 선택을 다시 한다 (기획서 §5.1).
      round.voidRestarts += 1;
      if (round.voidRestarts > MAX_VOID_RESTARTS) {
        this.finishRound(room, game, "SKIPPED");
        return;
      }
      this.restartLetterPhase(room, game);
      return;
    }

    // 랜덤 글자가 들어간 조합은 랜덤 글자만 다시 뽑는다. 처음 1번 + 재추첨 최대 10번.
    for (let attempt = 0; attempt <= MAX_LETTER_REDRAWS; attempt += 1) {
      const front = chosenFront ?? pick();
      const back = chosenBack ?? pick();
      if (this.hasAvailableWord(room, game, front, back)) {
        this.reveal(room, game, {
          front,
          back,
          frontWasRandom: chosenFront === null && round.frontPlayerId !== botId,
          backWasRandom: chosenBack === null && round.backPlayerId !== botId,
        });
        return;
      }
    }
    this.finishRound(room, game, "SKIPPED");
  }

  private restartLetterPhase(room: Room, game: Game): void {
    const round = game.round;
    round.letterSubmissions = {};
    round.letterRestart = "NO_WORD_FOR_CHOSEN_LETTERS";
    round.phaseEndsAt = this.deps.scheduler.now() + this.deps.timing.letterMs;
    this.schedule(room, game, this.deps.timing.letterMs, () => this.endLetterPhase(room, game));
    this.planBotLetter(room, game);
  }

  private reveal(room: Room, game: Game, letters: RevealedLetters): void {
    const round = game.round;
    round.letters = letters;
    round.letterRestart = null;
    round.phase = "WORD_INPUT";
    round.phaseEndsAt = this.deps.scheduler.now() + this.deps.timing.wordMs;
    round.hint = this.pickHint(room, game);
    this.scheduleWordPhase(room, game);
    this.planBotWord(room, game);
  }

  /**
   * 단어 입력 단계의 다음 전환을 예약한다.
   * 힌트가 있고 아직 공개 전이면 15초 시점에 힌트를 공개하고, 그 뒤 남은 시간이 끝나면 무승부로 처리한다 (기획서 §4.6).
   * 멈췄다가 재개할 때도 phaseEndsAt 기준으로 다시 계산하므로 같은 함수를 쓴다.
   */
  private scheduleWordPhase(room: Room, game: Game): void {
    const round = game.round;
    const remainingMs = Math.max(0, round.phaseEndsAt - this.deps.scheduler.now());
    const hint = round.hint;

    if (hint && !hint.revealed) {
      const revealWhenRemainingMs = this.deps.timing.wordMs - this.deps.timing.hintAfterMs;
      const untilHintMs = remainingMs - revealWhenRemainingMs;
      if (untilHintMs > 0) {
        this.schedule(room, game, untilHintMs, () => {
          hint.revealed = true;
          this.scheduleWordPhase(room, game);
        });
        return;
      }
      hint.revealed = true;
    }

    this.schedule(room, game, remainingMs, () => this.finishRound(room, game, "DRAW"));
  }

  private finishRound(
    room: Room,
    game: Game,
    outcome: RoundOutcome,
    winnerPlayerId: string | null = null,
    word: string | null = null,
  ): void {
    const round = game.round;
    this.cancelTimer(game);
    this.cancelBotTimer(game);
    round.botActAt = null;

    game.history.push({
      roundNumber: round.roundNumber,
      outcome,
      winnerPlayerId,
      word,
      frontLetter: round.letters?.front ?? null,
      backLetter: round.letters?.back ?? null,
      exampleWords: outcome === "DRAW" ? this.pickExampleWords(room, game) : [],
    });

    if (outcome === "WIN" && winnerPlayerId && word) {
      game.scores[winnerPlayerId] = (game.scores[winnerPlayerId] ?? 0) + 1;
      game.usedWordKeys.add(word);
      game.consecutiveDraws = 0;
    } else if (outcome === "DRAW") {
      game.consecutiveDraws += 1;
    }

    if (outcome === "WIN" && winnerPlayerId && (game.scores[winnerPlayerId] ?? 0) >= room.targetScore) {
      this.endGame(room, game, { winnerPlayerId, reason: "TARGET_SCORE" });
      return;
    }
    if (game.consecutiveDraws >= MAX_CONSECUTIVE_DRAWS) {
      this.endGame(room, game, { winnerPlayerId: this.leaderOf(game), reason: "CONSECUTIVE_DRAWS" });
      return;
    }

    round.phase = "ROUND_RESULT";
    round.phaseEndsAt = this.deps.scheduler.now() + this.deps.timing.resultMs;
    this.schedule(room, game, this.deps.timing.resultMs, () => this.startNextRound(room, game));
  }

  /** 멈췄던 단계가 끝났을 때 원래 하려던 전환을 이어서 한다. */
  private continuePhase(room: Room, game: Game): void {
    switch (game.round.phase) {
      case "LETTER_INPUT":
        this.endLetterPhase(room, game);
        return;
      case "WORD_INPUT":
        this.finishRound(room, game, "DRAW");
        return;
      case "ROUND_RESULT":
        this.startNextRound(room, game);
        return;
    }
  }

  /** 다음 라운드: 앞·뒤 글자 담당을 서로 바꾼다 (기획서 §2.2). */
  private startNextRound(room: Room, game: Game): void {
    const previous = game.round;
    game.round = this.newRound(previous.roundNumber + 1, previous.backPlayerId, previous.frontPlayerId);
    this.schedule(room, game, this.deps.timing.letterMs, () => this.endLetterPhase(room, game));
    this.planBotLetter(room, game);
  }

  private endGame(room: Room, game: Game, result: Omit<GameFinalView, "totalRounds">): void {
    this.cancelTimer(game);
    this.cancelBotTimer(game);
    game.status = "FINISHED";
    game.final = { ...result, totalRounds: game.history.length };
    room.status = "FINISHED";
    room.version += 1;
  }

  // ---- 도우미 -------------------------------------------------------------

  private newRound(roundNumber: number, frontPlayerId: string, backPlayerId: string): Round {
    return {
      roundId: this.deps.ids.roundId(),
      roundNumber,
      frontPlayerId,
      backPlayerId,
      phase: "LETTER_INPUT",
      phaseEndsAt: this.deps.scheduler.now() + this.deps.timing.letterMs,
      letterSubmissions: {},
      letterRestart: null,
      voidRestarts: 0,
      letters: null,
      hint: null,
      attempts: {},
      botActAt: null,
      botWord: null,
    };
  }

  /** 이번 게임에서 아직 정답으로 쓰이지 않은 단어가 하나라도 있는 조합인지 */
  private hasAvailableWord(room: Room, game: Game, front: string, back: string): boolean {
    return this.deps.dictionary.wordsFor(room.mode, front, back).some((key) => !game.usedWordKeys.has(key));
  }

  /**
   * 무승부 라운드에서 보여 줄 정답 예시를 고른다.
   * 자주 쓰는 단어부터 고르고, 이번 게임에서 이미 정답으로 쓰인 단어는 뺀다.
   */
  private pickExampleWords(room: Room, game: Game): string[] {
    const letters = game.round.letters;
    if (!letters) return [];
    try {
      const examples: string[] = [];
      for (const { key } of this.deps.dictionary.wordsByFrequency(room.mode, letters.front, letters.back)) {
        if (game.usedWordKeys.has(key)) continue;
        examples.push(key);
        if (examples.length >= DRAW_EXAMPLE_WORD_COUNT) break;
      }
      return examples;
    } catch (err) {
      // 예시는 부가 정보라서 사전 조회가 실패해도 라운드 진행은 막지 않는다.
      this.deps.reportError(err, "pickExampleWords");
      return [];
    }
  }

  /**
   * 아직 정답으로 쓰이지 않은 단어 중 자주 쓰는 단어(빈도 목록에 있는 단어)가 하나도 없는 조합이면
   * 15초 뒤 보여 줄 힌트 단어를 고른다. 자주 쓰는 단어가 있거나 힌트를 끈 방이면 힌트 없이 진행한다.
   */
  private pickHint(room: Room, game: Game): Round["hint"] {
    const letters = game.round.letters;
    if (!room.hintEnabled || !letters) return null;
    try {
      const available = this.deps.dictionary
        .wordsByFrequency(room.mode, letters.front, letters.back)
        .filter((entry) => !game.usedWordKeys.has(entry.key));
      const first = available[0];
      if (!first || available.some((entry) => entry.rank !== null)) return null;
      return { word: first.key, revealed: false };
    } catch (err) {
      // 힌트는 부가 기능이라서 사전 조회가 실패해도 라운드 진행은 막지 않는다.
      this.deps.reportError(err, "pickHint");
      return null;
    }
  }

  // ---- AI 상대 (혼자 연습하기) ----------------------------------------------

  /** 글자 선택 단계: 잠시 뒤 "골랐어요"를 표시한다. 실제 글자는 공개할 때 정한다. */
  private planBotLetter(room: Room, game: Game): void {
    if (!room.bot) return;
    const profile = BOT_PROFILES[room.bot.difficulty];
    const round = game.round;
    round.botWord = null;
    round.botActAt = this.deps.scheduler.now() + this.randomShare(this.deps.timing.letterMs, profile.letterAt);
    this.armBot(room, game);
  }

  /** 단어 입력 단계: 난이도에 맞게 아는 단어와 답할 시점을 정한다. 못 맞히는 라운드도 있다. */
  private planBotWord(room: Room, game: Game): void {
    if (!room.bot) return;
    const profile = BOT_PROFILES[room.bot.difficulty];
    const round = game.round;
    round.botWord = this.pickBotWord(room, game);
    if (round.botWord === null) {
      round.botActAt = null;
      this.cancelBotTimer(game);
      return;
    }
    round.botActAt = this.deps.scheduler.now() + this.randomShare(this.deps.timing.wordMs, profile.wordAt);
    this.armBot(room, game);
  }

  private pickBotWord(room: Room, game: Game): string | null {
    const bot = room.bot;
    const letters = game.round.letters;
    if (!bot || !letters) return null;
    const profile = BOT_PROFILES[bot.difficulty];
    if (this.deps.random.int(100) < profile.missPercent) return null;
    try {
      const known = this.deps.dictionary
        .wordsByFrequency(room.mode, letters.front, letters.back)
        .filter((entry) => !game.usedWordKeys.has(entry.key))
        .filter((entry) => profile.maxRank === null || (entry.rank !== null && entry.rank <= profile.maxRank));
      if (known.length === 0) return null;
      const window = Math.min(known.length, profile.choiceWindow);
      return known[this.deps.random.int(window)]?.key ?? null;
    } catch (err) {
      // 사전 조회가 실패하면 AI 는 이번 라운드를 쉰다. 게임 진행은 막지 않는다.
      this.deps.reportError(err, "pickBotWord");
      return null;
    }
  }

  /** 단계 길이 × [min, max] 비율 사이의 무작위 시간(ms). 단계가 끝나기 전에 행동하도록 상한을 둔다. */
  private randomShare(phaseMs: number, share: { min: number; max: number }): number {
    const min = Math.floor(phaseMs * share.min);
    const max = Math.max(min, Math.floor(phaseMs * share.max));
    const delay = min + this.deps.random.int(max - min + 1);
    return Math.min(delay, Math.max(0, phaseMs - 1));
  }

  /** round.botActAt 에 AI 행동을 예약한다. 라운드·단계가 바뀌었거나 멈춘 상태면 실행하지 않는다. */
  private armBot(room: Room, game: Game): void {
    this.cancelBotTimer(game);
    const round = game.round;
    if (round.botActAt === null || game.paused) return;

    const token = game.botToken;
    const roomCode = room.roomCode;
    const roundId = round.roundId;
    const phase = round.phase;
    const delayMs = Math.max(0, round.botActAt - this.deps.scheduler.now());

    game.botTimer = this.deps.scheduler.schedule(() => {
      const current = this.deps.store.get(roomCode);
      if (
        !current ||
        current.game !== game ||
        game.botToken !== token ||
        game.status !== "PLAYING" ||
        game.paused ||
        game.round.roundId !== roundId ||
        game.round.phase !== phase
      ) {
        return;
      }
      game.botTimer = null;
      try {
        this.botAct(current, game);
      } catch (err) {
        this.deps.reportError(err, `AI 행동 실패 (room ${roomCode})`);
      }
      this.deps.onChange(roomCode);
    }, delayMs);
  }

  private botAct(room: Room, game: Game): void {
    const bot = room.bot;
    const round = game.round;
    round.botActAt = null;
    if (!bot) return;

    if (round.phase === "LETTER_INPUT") {
      if (Object.hasOwn(round.letterSubmissions, bot.playerId)) return;
      // 표시용 글자. 공개할 때는 단어가 있는 조합이 되도록 다시 정한다.
      const pool = lettersFor(room.mode);
      round.letterSubmissions[bot.playerId] = pool[this.deps.random.int(pool.length)] as string;
      return;
    }

    if (round.phase === "WORD_INPUT") {
      const word = round.botWord;
      if (!word || game.usedWordKeys.has(word)) return;
      if (this.deps.scheduler.now() > round.phaseEndsAt) return;
      this.finishRound(room, game, "WIN", bot.playerId, word);
    }
  }

  private cancelBotTimer(game: Game): void {
    if (game.botTimer !== null) {
      this.deps.scheduler.cancel(game.botTimer);
      game.botTimer = null;
    }
    game.botToken += 1;
  }

  private leaderOf(game: Game): string | null {
    const [first, second] = Object.entries(game.scores);
    if (!first || !second || first[1] === second[1]) return null;
    return first[1] > second[1] ? first[0] : second[0];
  }

  /** 오답 횟수를 올리고(상대 화면에 시도 중임을 보여 주기 위해) 오류를 던진다. */
  private reject(room: Room, round: Round, playerId: string, code: ErrorCode, message: string): never {
    round.attempts[playerId] = (round.attempts[playerId] ?? 0) + 1;
    this.deps.onChange(room.roomCode);
    throw new DomainError(code, message);
  }

  private requireRoomMember(ref: PlayerRef): Room {
    const room = this.deps.store.get(ref.roomCode);
    if (!room || !findPlayer(room, ref.playerId)) {
      throw new DomainError(ERROR_CODES.NOT_IN_ROOM, "참여 중인 방이 없어요.");
    }
    return room;
  }

  /** 제출 요청이 지금 진행 중인 게임·라운드를 가리키는지 확인한다 (기획서 §4.3 1~3). */
  private requireCurrentRound(
    ref: PlayerRef,
    gameId: string,
    roundId: string,
  ): { room: Room; game: Game; round: Round } {
    const room = this.requireRoomMember(ref);
    const game = room.game;
    if (!game || game.gameId !== gameId || game.status !== "PLAYING") {
      throw new DomainError(ERROR_CODES.STALE_REQUEST, "이미 끝났거나 다른 게임에 대한 요청이에요.");
    }
    if (!Object.hasOwn(game.scores, ref.playerId)) {
      throw new DomainError(ERROR_CODES.NOT_IN_ROOM, "이 게임의 참가자가 아니에요.");
    }
    if (game.round.roundId !== roundId) {
      throw new DomainError(ERROR_CODES.STALE_REQUEST, "지난 라운드에 대한 요청이에요.");
    }
    if (game.paused) {
      throw new DomainError(ERROR_CODES.GAME_PAUSED, "상대의 연결을 기다리는 중이에요. 잠시만 기다려 주세요.");
    }
    return { room, game, round: game.round };
  }

  /**
   * 단계 전환 예약. 실행 시점에 방·게임·번호가 그대로인지 다시 확인해
   * 타이머가 늦거나 중복으로 실행되어도 단계가 두 번 바뀌지 않게 한다 (기획서 §8.3).
   */
  private schedule(room: Room, game: Game, delayMs: number, transition: () => void): void {
    this.cancelTimer(game);
    const token = game.timerToken;
    const roomCode = room.roomCode;

    game.timer = this.deps.scheduler.schedule(() => {
      const current = this.deps.store.get(roomCode);
      if (!current || current.game !== game || game.timerToken !== token || game.status !== "PLAYING") return;
      game.timer = null;
      try {
        transition();
      } catch (err) {
        this.deps.reportError(err, `게임 단계 전환 실패 (room ${roomCode})`);
      }
      this.deps.onChange(roomCode);
    }, delayMs);
  }

  private cancelTimer(game: Game): void {
    if (game.timer !== null) {
      this.deps.scheduler.cancel(game.timer);
      game.timer = null;
    }
    game.timerToken += 1;
  }

  private buildView(room: Room, game: Game, playerId: string): GameView {
    const round = game.round;
    const opponentId = Object.keys(game.scores).find((id) => id !== playerId) ?? null;
    const finished = game.status === "FINISHED";
    const waiting = room.players.filter((player) => !player.connected && Object.hasOwn(game.scores, player.playerId));
    const deadlines = waiting
      .map((player) => player.reconnectDeadline)
      .filter((deadline): deadline is number => deadline !== null);

    return {
      gameId: game.gameId,
      roundId: round.roundId,
      roundNumber: round.roundNumber,
      phase: finished ? "FINISHED" : round.phase,
      phaseEndsAt: finished || game.paused ? null : round.phaseEndsAt,
      serverNow: this.deps.scheduler.now(),
      targetScore: room.targetScore,
      myRole: round.frontPlayerId === playerId ? "FRONT" : "BACK",
      frontPlayerId: round.frontPlayerId,
      backPlayerId: round.backPlayerId,
      myLetter: round.letterSubmissions[playerId] ?? null,
      opponentLetterSubmitted: opponentId !== null && Object.hasOwn(round.letterSubmissions, opponentId),
      letterRestart: round.letterRestart,
      // 글자 선택 중에는 상대 글자를 절대 내보내지 않는다.
      letters: round.phase === "LETTER_INPUT" ? null : round.letters,
      scores: { ...game.scores },
      hintWord: round.phase === "WORD_INPUT" && round.hint?.revealed ? round.hint.word : null,
      opponentAttempts: opponentId === null ? 0 : (round.attempts[opponentId] ?? 0),
      consecutiveDraws: game.consecutiveDraws,
      lastResult: game.history[game.history.length - 1] ?? null,
      paused:
        game.paused && !finished
          ? {
              waitingForPlayerIds: waiting.map((player) => player.playerId),
              deadline: deadlines.length > 0 ? Math.min(...deadlines) : this.deps.scheduler.now(),
              remainingMs: game.paused.remainingMs,
            }
          : null,
      final: game.final,
    };
  }
}
