// apps/server/src/transport/socket/handleWithAck.ts

import { ERROR_CODES, fail, ok, type Ack, type Result } from "@word-battle/shared";
import { DomainError } from "../../domain/errors";
import type { Logger } from "../../infra/logger";
import { PayloadValidationError } from "./payload";

/**
 * Socket.IO 이벤트 핸들러를 감싸 공통 예외 처리를 적용한다.
 * - 잘못된 입력      -> INVALID_PAYLOAD 응답 (문제 필드 포함)
 * - 게임 규칙 위반   -> DomainError 의 코드·문구 그대로 응답
 * - 예기치 못한 오류 -> 내부 정보를 숨기고 INTERNAL_ERROR 응답 (상세는 서버 로그에만 기록)
 * - ack 콜백이 없으면 응답하지 않는다. 클라이언트가 마음대로 만들 수 있는 상황이므로
 *   로그는 debug 수준으로만 남긴다 (로그 폭주 방지).
 * - 응답(ack)은 항상 정확히 한 번만 보낸다.
 */
export function handleWithAck<TData>(
  log: Logger,
  eventName: string,
  handler: (payload: unknown) => TData | Promise<TData>,
): (payload: unknown, ack?: Ack<TData>) => void {
  return (payload, ack) => {
    if (typeof ack !== "function") {
      log.debug({ event: eventName }, "ack 콜백 없이 요청이 들어와 무시합니다.");
      return;
    }

    void (async () => {
      let result: Result<TData>;
      try {
        result = ok(await handler(payload));
      } catch (err) {
        if (err instanceof PayloadValidationError) {
          result = fail(ERROR_CODES.INVALID_PAYLOAD, err.message, err.field);
        } else if (err instanceof DomainError) {
          result = fail(err.code, err.message);
        } else {
          log.error({ err, event: eventName }, "소켓 이벤트 처리 중 오류");
          result = fail(ERROR_CODES.INTERNAL_ERROR, "서버 내부 오류가 발생했습니다.");
        }
      }

      try {
        ack(result);
      } catch (err) {
        log.error({ err, event: eventName }, "ack 응답 전송 중 오류");
      }
    })();
  };
}
