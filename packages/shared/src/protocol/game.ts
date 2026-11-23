// packages/shared/src/protocol/game.ts

import { z } from "zod";

export type PlayerRole = "FRONT" | "BACK";

/** 게임 화면 단계. FINISHED 는 게임 전체가 끝난 상태다. */
export type GamePhase = "LETTER_INPUT" | "WORD_INPUT" | "ROUND_RESULT" | "FINISHED";

/** WIN: 승자 있음, DRAW: 30초 안에 정답 없음, SKIPPED: 단어가 있는 글자 조합을 만들지 못해 건너뜀 */
export type RoundOutcome = "WIN" | "DRAW" | "SKIPPED";

export type GameEndReason = "TARGET_SCORE" | "CONSECUTIVE_DRAWS" | "OPPONENT_LEFT" | "OPPONENT_DISCONNECTED";

/** 두 사람이 직접 고른 조합에 단어가 없어 글자 선택을 다시 하는 경우 */
export type LetterRestartReason = "NO_WORD_FOR_CHOSEN_LETTERS";

// ---- 입력 스키마 ---------------------------------------------------------
// 모든 게임 제출에는 gameId·roundId 를 담아 오래된 요청이 처리되지 않게 한다 (기획서 §10).

const idSchema = z.string().min(1).max(100);

export const letterSubmitSchema = z.object({
  gameId: idSchema,
  roundId: idSchema,
  letter: z.string().max(8),
});

export const wordSubmitSchema = z.object({
  gameId: idSchema,
  roundId: idSchema,
  word: z.string().max(100),
});

export type LetterSubmitPayload = z.input<typeof letterSubmitSchema>;
export type WordSubmitPayload = z.input<typeof wordSubmitSchema>;
export type LetterSubmitInput = z.output<typeof letterSubmitSchema>;
export type WordSubmitInput = z.output<typeof wordSubmitSchema>;

// ---- 상태 타입 -----------------------------------------------------------

export interface RevealedLetters {
  front: string;
  back: string;
  /** 시간 안에 고르지 않아 서버가 무작위로 정한 글자인지 */
  frontWasRandom: boolean;
  backWasRandom: boolean;
}

export interface RoundResultView {
  roundNumber: number;
  outcome: RoundOutcome;
  winnerPlayerId: string | null;
  word: string | null;
  frontLetter: string | null;
  backLetter: string | null;
  /** 아무도 맞히지 못한 라운드(DRAW)에서 보여 주는 정답 예시. 그 밖의 결과에서는 빈 배열이다. */
  exampleWords: string[];
}

/** 누군가 연결이 끊겨 게임이 멈춘 상태 (기획서 §5.2) */
export interface GamePauseView {
  /** 돌아오기를 기다리는 플레이어 */
  waitingForPlayerIds: string[];
  /** 가장 먼저 다가오는 재접속 마감 시각(서버 ms) */
  deadline: number;
  /** 멈춘 단계에 남아 있던 시간. 재개되면 이 시간부터 다시 흐른다. */
  remainingMs: number;
}

export interface GameFinalView {
  /** 무승부로 끝났거나 상대가 나가 중단되면 null */
  winnerPlayerId: string | null;
  reason: GameEndReason;
  totalRounds: number;
}

/**
 * 플레이어 한 명에게 보내는 게임 상태.
 * 글자 공개 전에는 상대가 고른 글자를 담지 않는다 (기획서 §4.1).
 */
export interface GameView {
  gameId: string;
  roundId: string;
  roundNumber: number;
  phase: GamePhase;
  /** 현재 단계가 끝나는 서버 시각(ms). 게임이 끝났거나 멈춘 동안에는 null. */
  phaseEndsAt: number | null;
  /** 이 상태를 만든 순간의 서버 시각(ms). 클라이언트 시계 차이를 보정하는 데 쓴다. */
  serverNow: number;
  targetScore: number;
  myRole: PlayerRole;
  frontPlayerId: string;
  backPlayerId: string;
  /** 이번 라운드에 내가 고른 글자 */
  myLetter: string | null;
  /** 상대가 글자를 골랐는지 (무슨 글자인지는 공개하지 않는다) */
  opponentLetterSubmitted: boolean;
  letterRestart: LetterRestartReason | null;
  /** 공개된 두 글자. 글자 선택 중에는 null. */
  letters: RevealedLetters | null;
  scores: Record<string, number>;
  /**
   * 자주 쓰는 단어가 없는 조합에서 단어 입력 15초가 지나면 보여 주는 정답 단어.
   * 그 전이나 힌트가 없는 라운드에서는 null. 그대로 입력해도 정답으로 인정된다.
   */
  hintWord: string | null;
  /** 이번 라운드에 상대가 낸 오답 횟수 (상대가 시도 중인지 보여 주는 용도, 단어는 비공개) */
  opponentAttempts: number;
  consecutiveDraws: number;
  lastResult: RoundResultView | null;
  /** 연결이 끊긴 사람이 있어 멈춘 동안에만 값이 있다. */
  paused: GamePauseView | null;
  final: GameFinalView | null;
}
