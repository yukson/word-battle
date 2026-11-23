// packages/shared/src/protocol/result.ts

/**
 * 서버 → 클라이언트 응답(ack)과 HTTP 오류 응답의 공통 형식.
 * 모든 Socket.IO 요청은 성공/실패를 이 구조로 돌려준다.
 */

export const ERROR_CODES = {
  INVALID_PAYLOAD: "INVALID_PAYLOAD",
  NOT_FOUND: "NOT_FOUND",
  INTERNAL_ERROR: "INTERNAL_ERROR",
  /** 존재하지 않는 방 코드 */
  ROOM_NOT_FOUND: "ROOM_NOT_FOUND",
  /** 이미 2명이 입장한 방 */
  ROOM_FULL: "ROOM_FULL",
  /** 게임이 이미 시작된 방 */
  ROOM_ALREADY_STARTED: "ROOM_ALREADY_STARTED",
  /** 이미 다른 방에 참여 중인 연결 */
  ALREADY_IN_ROOM: "ALREADY_IN_ROOM",
  /** 참여 중인 방이 없는 연결 */
  NOT_IN_ROOM: "NOT_IN_ROOM",
  /** 현재 역할/상태에서 허용되지 않는 동작 */
  NOT_ALLOWED: "NOT_ALLOWED",
  /** 끝난 게임이나 지난 라운드에 대한 요청 */
  STALE_REQUEST: "STALE_REQUEST",
  /** 서버 기준 마감 시각이 지난 제출 */
  TIME_UP: "TIME_UP",
  /** 모드에 맞지 않는 글자 */
  LETTER_INVALID: "LETTER_INVALID",
  /** 이번 라운드에 이미 글자를 냄 */
  LETTER_ALREADY_SUBMITTED: "LETTER_ALREADY_SUBMITTED",
  /** 빈 값이거나 허용하지 않는 문자가 섞인 단어 */
  WORD_INVALID: "WORD_INVALID",
  /** 앞·뒤 글자 조건이 맞지 않는 단어 */
  WORD_LETTER_MISMATCH: "WORD_LETTER_MISMATCH",
  /** 사전에 없는 단어 */
  WORD_NOT_IN_DICTIONARY: "WORD_NOT_IN_DICTIONARY",
  /** 이번 게임에서 이미 정답으로 쓰인 단어 */
  WORD_ALREADY_USED: "WORD_ALREADY_USED",
  /** 재접속 정보가 맞지 않거나 이전 방·자리가 더 이상 없음 */
  SESSION_INVALID: "SESSION_INVALID",
  /** 상대 연결을 기다리느라 게임이 멈춘 상태 */
  GAME_PAUSED: "GAME_PAUSED",
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface AppErrorBody {
  code: ErrorCode;
  /** 사용자에게 보여 줄 수 있는 설명 */
  message: string;
  /** 입력 오류일 때 문제가 된 필드 이름 (예: "nickname") */
  field?: string;
}

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: AppErrorBody };

export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

export function fail(code: ErrorCode, message: string, field?: string): Result<never> {
  const error: AppErrorBody = field === undefined ? { code, message } : { code, message, field };
  return { ok: false, error };
}
