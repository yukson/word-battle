// apps/web/src/lib/socket.ts

import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@word-battle/shared";

export type AppClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * 타입이 적용된 소켓 클라이언트를 만든다.
 * autoConnect를 끄고, 연결 시점은 호출하는 쪽(훅)이 정한다.
 */
export function createAppSocket(url: string): AppClientSocket {
  return io(url, {
    autoConnect: false,
    timeout: 5000,
    reconnectionDelay: 500,
    reconnectionDelayMax: 5000,
  });
}
