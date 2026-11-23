// apps/server/src/transport/socket/payload.ts

import type { z } from "zod";

/** 클라이언트가 보낸 payload가 스키마와 맞지 않을 때 던지는 오류 */
export class PayloadValidationError extends Error {
  /** 문제가 된 필드 이름 (예: "nickname") */
  readonly field: string | undefined;

  constructor(message: string, field?: string) {
    super(message);
    this.name = "PayloadValidationError";
    this.field = field;
  }
}

/**
 * 클라이언트 입력은 신뢰하지 않는다 (§8.2).
 * 스키마에 맞지 않으면 PayloadValidationError를 던진다.
 * 우리가 직접 작성한(custom) 오류 문구는 사용자에게 그대로 보여 주고,
 * 그 외에는 라이브러리 기본 문구 대신 일반 문구를 쓴다.
 */
export function parsePayload<S extends z.ZodType>(schema: S, payload: unknown): z.output<S> {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const field = first && first.path.length > 0 ? String(first.path[0]) : undefined;
    const where = field ? ` (${field})` : "";
    const message =
      first && first.code === "custom" ? first.message : `요청 형식이 올바르지 않습니다${where}.`;
    throw new PayloadValidationError(message, field);
  }
  return parsed.data;
}
