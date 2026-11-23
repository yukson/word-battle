// apps/server/src/transport/socket/session.ts

import { ERROR_CODES } from "@word-battle/shared";
import type { RoomService } from "../../application/RoomService";
import { DomainError } from "../../domain/errors";
import type { AppSocket, PlayerSession } from "./types";

/**
 * 소켓에 기록된 세션이 아직 유효한지 확인한다.
 * 방이 닫혔거나 자리가 비워졌다면 오래된 세션을 지우고 null 을 반환한다.
 */
export function getValidSession(socket: AppSocket, rooms: RoomService): PlayerSession | null {
  const session = socket.data.session;
  if (!session) return null;

  if (!rooms.hasPlayer(session)) {
    socket.data.session = undefined;
    void socket.leave(session.roomCode);
    return null;
  }
  return session;
}

/** 방에 참여 중인 소켓만 통과시킨다. */
export function requireSession(socket: AppSocket, rooms: RoomService): PlayerSession {
  const session = getValidSession(socket, rooms);
  if (!session) {
    throw new DomainError(ERROR_CODES.NOT_IN_ROOM, "참여 중인 방이 없어요.");
  }
  return session;
}

/** 이미 방에 참여 중인 소켓이 다른 방을 만들거나 들어가는 것을 막는다. */
export function assertNotInRoom(socket: AppSocket, rooms: RoomService): void {
  if (getValidSession(socket, rooms)) {
    throw new DomainError(ERROR_CODES.ALREADY_IN_ROOM, "이미 방에 참여 중이에요. 먼저 방을 나가 주세요.");
  }
}
