// apps/web/src/lib/request.ts

import type { Ack, ClientToServerEvents, ErrorCode } from "@word-battle/shared";
import type { AppClientSocket } from "./socket";

export const REQUEST_TIMEOUT_MS = 5000;

type EventName = keyof ClientToServerEvents;
type PayloadOf<E extends EventName> = Parameters<ClientToServerEvents[E]>[0];
type DataOf<E extends EventName> =
  Parameters<ClientToServerEvents[E]>[1] extends Ack<infer T> ? T : never;

/** 서버 오류 코드 + 클라이언트에서만 생기는 네트워크 오류 */
export type ClientErrorCode = ErrorCode | "NETWORK_ERROR";

export interface ClientError {
  code: ClientErrorCode;
  message: string;
  field?: string;
}

export type ClientResult<T> = { ok: true; data: T } | { ok: false; error: ClientError };

function networkError(message: string): { ok: false; error: ClientError } {
  return { ok: false, error: { code: "NETWORK_ERROR", message } };
}

function looksLikeResult(value: unknown): value is ClientResult<unknown> {
  return typeof value === "object" && value !== null && "ok" in value;
}

/**
 * 서버에 요청을 보내고 응답(ack)을 기다린다.
 * 연결 끊김·시간 초과·이상한 응답도 예외 없이 ClientResult 로 돌려준다.
 */
export async function request<E extends EventName>(
  socket: AppClientSocket,
  event: E,
  payload: PayloadOf<E>,
): Promise<ClientResult<DataOf<E>>> {
  if (!socket.connected) {
    return networkError("서버에 연결되어 있지 않아요. 연결되면 다시 시도해 주세요.");
  }

  try {
    // socket.io 의 제네릭 타입이 이벤트 이름을 좁히지 못해 최소한의 형태로 다룬다.
    const emitter = socket.timeout(REQUEST_TIMEOUT_MS) as unknown as {
      emitWithAck: (eventName: string, body: unknown) => Promise<unknown>;
    };
    const result = await emitter.emitWithAck(event, payload);
    if (!looksLikeResult(result)) {
      return networkError("서버 응답을 이해하지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
    return result as ClientResult<DataOf<E>>;
  } catch {
    return networkError("서버 응답이 늦어지고 있어요. 잠시 후 다시 시도해 주세요.");
  }
}
