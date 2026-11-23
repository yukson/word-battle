// apps/server/src/transport/socket/publish.ts

import { EVENTS, type RoomClosedReason } from "@word-battle/shared";
import type { GameService } from "../../application/GameService";
import type { RoomService } from "../../application/RoomService";
import type { AppServer } from "./types";

/** 플레이어 한 명에게만 보내기 위한 Socket.IO 채널 이름 */
export function playerChannel(playerId: string): string {
  return `player:${playerId}`;
}

export type Publish = (roomCode: string) => void;
export type CloseRoom = (roomCode: string, reason: RoomClosedReason) => void;

/**
 * 방 상태(모두에게 같은 내용)와 게임 상태(플레이어마다 다른 내용)를 함께 보낸다.
 * 게임 상태는 상대 글자를 숨긴 채 플레이어별로 따로 만든다.
 */
export function createPublisher(io: AppServer, rooms: RoomService, games: GameService): Publish {
  return (roomCode) => {
    const room = rooms.snapshot(roomCode);
    if (!room) return;

    io.to(roomCode).emit(EVENTS.ROOM_STATE, room);
    for (const player of room.players) {
      const view = games.viewFor(roomCode, player.playerId);
      if (view) {
        io.to(playerChannel(player.playerId)).emit(EVENTS.GAME_STATE, view);
      }
    }
  };
}

/** 방이 닫혔음을 방 안의 모든 소켓에 알리고 방 채널에서 내보낸다. */
export function createRoomCloser(io: AppServer): CloseRoom {
  return (roomCode, reason) => {
    io.to(roomCode).emit(EVENTS.ROOM_CLOSED, { roomCode, reason });
    io.in(roomCode).socketsLeave(roomCode);
  };
}
