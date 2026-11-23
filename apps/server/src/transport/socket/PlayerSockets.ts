// apps/server/src/transport/socket/PlayerSockets.ts

import type { AppSocket } from "./types";

/**
 * 플레이어마다 지금 그 자리를 쓰고 있는 소켓 하나를 기억한다.
 * 새로고침하면 새 소켓이 같은 자리로 들어오므로, 늦게 도착한 옛 소켓의 끊김 알림을 무시하는 데 쓴다.
 */
export class PlayerSockets {
  private readonly sockets = new Map<string, AppSocket>();

  /** 자리를 이 소켓에 연결한다. 이전 소켓이 있으면 돌려준다. */
  bind(playerId: string, socket: AppSocket): AppSocket | undefined {
    const previous = this.sockets.get(playerId);
    this.sockets.set(playerId, socket);
    return previous && previous !== socket ? previous : undefined;
  }

  /** 이 소켓이 자리의 현재 주인일 때만 연결을 풀고 true 를 돌려준다. */
  releaseIf(playerId: string, socket: AppSocket): boolean {
    if (this.sockets.get(playerId) !== socket) return false;
    this.sockets.delete(playerId);
    return true;
  }
}
