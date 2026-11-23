// apps/server/src/application/ConnectionService.ts

import type { RoomClosedReason } from "@word-battle/shared";
import { findPlayer, isHost, type Player, type Room } from "../domain/room/room";
import type { Scheduler } from "../infra/clock";
import type { RoomStore } from "../infra/store/RoomStore";
import type { GameService } from "./GameService";
import type { PlayerRef, RoomService } from "./RoomService";

/** 연결 처리 결과를 플레이어에게 알리는 전송 계층 동작 */
export interface ConnectionEffects {
  /** 방·게임 상태를 다시 보낸다. */
  publish(roomCode: string): void;
  /** 방이 닫혔음을 남은 플레이어에게 알리고 채널에서 내보낸다. */
  closeRoom(roomCode: string, reason: RoomClosedReason): void;
}

export interface ConnectionServiceDeps {
  store: RoomStore;
  rooms: RoomService;
  games: GameService;
  scheduler: Scheduler;
  /** 끊긴 플레이어를 기다리는 시간 */
  waitMs: number;
  effects: ConnectionEffects;
}

/**
 * 연결 끊김·재접속 처리 (기획서 §5.2).
 *
 * - 끊기면 30초 재접속 대기. 게임 중이면 게임을 멈춘다.
 * - 대기실·게임 종료 후: 30초가 지나면 나간 것으로 처리한다 (게스트는 자리 비움, 방장은 방 닫힘).
 * - 게임 중: 30초가 지나면 상대의 승리로 끝낸다. 상대도 끊겨 있으면 상대를 30초 더 기다리고,
 *   상대가 돌아오면 상대 승리, 상대도 돌아오지 않으면 승부 없이 방을 지운다.
 */
export class ConnectionService {
  private readonly deps: ConnectionServiceDeps;
  /** "방코드:플레이어ID" → 재접속 마감 타이머 */
  private readonly timers = new Map<string, unknown>();

  constructor(deps: ConnectionServiceDeps) {
    this.deps = deps;
  }

  /** 소켓이 끊겼을 때 (같은 자리로 다른 소켓이 이미 들어온 경우에는 호출하지 않는다) */
  playerDisconnected(ref: PlayerRef): void {
    const deadline = this.deps.scheduler.now() + this.deps.waitMs;
    if (!this.deps.rooms.markDisconnected(ref, deadline)) return;

    this.deps.games.pause(ref.roomCode);
    this.startTimer(ref);
    this.deps.effects.publish(ref.roomCode);
  }

  /** 재접속에 성공했을 때 */
  playerResumed(ref: PlayerRef): void {
    this.cancelTimer(ref);
    const room = this.deps.store.get(ref.roomCode);
    if (!room) return;

    // 내가 없는 사이 상대가 재접속 시간을 넘겨 기권했다면 내가 이긴다.
    const forfeited = room.players.find((player) => player.forfeited && player.playerId !== ref.playerId);
    if (forfeited && this.deps.games.forfeit(room.roomCode, ref.playerId)) {
      this.deps.effects.publish(room.roomCode);
      this.removePlayer(room, forfeited);
      return;
    }

    if (room.players.every((player) => player.connected)) {
      this.deps.games.resume(room.roomCode);
    }
    this.deps.effects.publish(room.roomCode);
  }

  /** 플레이어가 직접 나갈 때 남아 있는 타이머를 지운다. */
  forgetPlayer(ref: PlayerRef): void {
    this.cancelTimer(ref);
  }

  /** 방이 닫힐 때 그 방의 타이머를 모두 지운다. */
  forgetRoom(roomCode: string): void {
    for (const key of [...this.timers.keys()]) {
      if (key.startsWith(`${roomCode}:`)) {
        this.deps.scheduler.cancel(this.timers.get(key));
        this.timers.delete(key);
      }
    }
  }

  /** 서버 종료 시 모든 타이머를 정리한다. */
  dispose(): void {
    for (const handle of this.timers.values()) this.deps.scheduler.cancel(handle);
    this.timers.clear();
  }

  // ---- 내부 ---------------------------------------------------------------

  private expire(ref: PlayerRef): void {
    this.timers.delete(timerKey(ref));
    const room = this.deps.store.get(ref.roomCode);
    const player = room ? findPlayer(room, ref.playerId) : undefined;
    if (!room || !player || player.connected) return;

    if (room.game?.status !== "PLAYING") {
      this.removePlayer(room, player);
      return;
    }

    const opponent = room.players.find((other) => other.playerId !== player.playerId);
    if (opponent?.connected) {
      this.deps.games.forfeit(room.roomCode, opponent.playerId);
      this.deps.effects.publish(room.roomCode);
      this.removePlayer(room, player);
      return;
    }
    if (opponent?.forfeited) {
      // 두 사람 모두 돌아오지 않았다: 승부 없이 방을 지운다.
      this.deps.games.abandon(room.roomCode);
      this.forgetRoom(room.roomCode);
      this.deps.store.delete(room.roomCode);
      return;
    }
    // 상대도 끊겨 있지만 아직 기다리는 중: 결과는 상대가 돌아오는지에 따라 정한다.
    player.forfeited = true;
    room.version += 1;
  }

  /** 시간이 지난 플레이어를 나간 것으로 처리한다 (나가기 규칙과 같다). */
  private removePlayer(room: Room, player: Player): void {
    const ref = { roomCode: room.roomCode, playerId: player.playerId };
    this.cancelTimer(ref);

    if (isHost(room, player.playerId)) {
      this.deps.rooms.leaveRoom(ref);
      this.forgetRoom(room.roomCode);
      this.deps.effects.closeRoom(room.roomCode, "HOST_DISCONNECTED");
      return;
    }
    this.deps.rooms.leaveRoom(ref);
    this.deps.effects.publish(room.roomCode);
  }

  private startTimer(ref: PlayerRef): void {
    this.cancelTimer(ref);
    const handle = this.deps.scheduler.schedule(() => this.expire(ref), this.deps.waitMs);
    this.timers.set(timerKey(ref), handle);
  }

  private cancelTimer(ref: PlayerRef): void {
    const key = timerKey(ref);
    const handle = this.timers.get(key);
    if (handle !== undefined) {
      this.deps.scheduler.cancel(handle);
      this.timers.delete(key);
    }
  }
}

function timerKey(ref: PlayerRef): string {
  return `${ref.roomCode}:${ref.playerId}`;
}
