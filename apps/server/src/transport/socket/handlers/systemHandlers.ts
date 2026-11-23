// apps/server/src/transport/socket/handlers/systemHandlers.ts

import { EVENTS, pingPayloadSchema, type PingResponse } from "@word-battle/shared";
import type { Logger } from "../../../infra/logger";
import { handleWithAck } from "../handleWithAck";
import { parsePayload } from "../payload";
import type { AppSocket } from "../types";

/** 연결 확인용 시스템 이벤트 핸들러 */
export function registerSystemHandlers(socket: AppSocket, log: Logger): void {
  socket.on(
    EVENTS.SYSTEM_PING,
    handleWithAck<PingResponse>(log, EVENTS.SYSTEM_PING, (payload) => {
      const { clientTime } = parsePayload(pingPayloadSchema, payload);
      return { clientTime, serverTime: Date.now() };
    }),
  );
}
