// apps/server/src/domain/game/types.ts

import type {
  GameFinalView,
  LetterRestartReason,
  RevealedLetters,
  RoundResultView,
} from "@word-battle/shared";

export type RoundPhase = "LETTER_INPUT" | "WORD_INPUT" | "ROUND_RESULT";

/** 진행 중인 라운드 (서버 전용, 상대 글자가 담겨 있으므로 그대로 내보내지 않는다) */
export interface Round {
  roundId: string;
  roundNumber: number;
  frontPlayerId: string;
  backPlayerId: string;
  phase: RoundPhase;
  /** 현재 단계가 끝나는 서버 시각(ms) */
  phaseEndsAt: number;
  /** playerId → 고른 글자. 공개 전에는 본인 것만 보여 준다. */
  letterSubmissions: Record<string, string>;
  letterRestart: LetterRestartReason | null;
  /** 직접 고른 조합에 단어가 없어 글자 선택을 다시 한 횟수 */
  voidRestarts: number;
  letters: RevealedLetters | null;
  /** 자주 쓰는 단어가 없는 조합일 때 15초 뒤 보여 줄 정답. revealed 가 true 가 되기 전에는 내보내지 않는다. */
  hint: { word: string; revealed: boolean } | null;
  /** playerId → 이번 라운드에 거부된 단어 제출 횟수 */
  attempts: Record<string, number>;
  /** AI 상대가 다음 행동(글자 선택 표시 또는 정답 제출)을 할 서버 시각. 할 일이 없으면 null. */
  botActAt: number | null;
  /** 이번 라운드에 AI 가 낼 정답. 못 맞히는 라운드면 null. 결과 전에는 내보내지 않는다. */
  botWord: string | null;
}

export interface Game {
  gameId: string;
  status: "PLAYING" | "FINISHED";
  round: Round;
  /** playerId → 점수 */
  scores: Record<string, number>;
  /** 이번 게임에서 정답으로 인정된 단어 키 (기획서 §4.4) */
  usedWordKeys: Set<string>;
  consecutiveDraws: number;
  history: RoundResultView[];
  final: GameFinalView | null;
  /** 연결이 끊긴 사람이 있어 멈춘 동안: 멈춘 단계에 남아 있던 시간 */
  paused: { remainingMs: number; botRemainingMs: number | null } | null;
  /** 예약된 단계 전환 타이머 */
  timer: unknown;
  /** 타이머가 늦게 실행되어도 이미 지난 단계를 다시 전환하지 않도록 쓰는 번호 */
  timerToken: number;
  /** AI 상대의 행동 타이머 (단계 전환 타이머와 따로 돈다) */
  botTimer: unknown;
  botToken: number;
}
