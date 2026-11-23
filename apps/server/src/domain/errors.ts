// apps/server/src/domain/errors.ts

import type { ErrorCode } from "@word-battle/shared";

/**
 * 게임 규칙 위반처럼 "예상된" 오류.
 * message 는 사용자에게 그대로 보여 줄 수 있는 문구로 작성한다.
 */
export class DomainError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "DomainError";
    this.code = code;
  }
}
