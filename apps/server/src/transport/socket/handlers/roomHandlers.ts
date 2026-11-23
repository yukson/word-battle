// apps/server/src/transport/socket/handlers/roomHandlers.ts

import {
  EVENTS,
  createRoomSchema,
  joinRoomSchema,
  readySchema,
  type EmptyPayload,
  type RoomEntryResult,
  type RoomSnapshot,
} from "@word-battle/shared";
import type { ConnectionService } from "../../../application/ConnectionService";
import type { GameService } from "../../../application/GameService";
import type { RoomService } from "../../../application/RoomService";
import type { Logger } from "../../../infra/logger";
import { handleWithAck } from "../handleWithAck";
import { parsePayload } from "../payload";
import type { PlayerSockets } from "../PlayerSockets";
import { playerChannel, type CloseRoom, type Publish } from "../publish";
import { assertNotInRoom, requireSession } from "../session";
import type { AppSocket } from "../types";

interface Deps {
  socket: AppSocket;
  rooms: RoomService;
  games: GameService;
  connections: ConnectionService;
  playerSockets: PlayerSockets;
  publish: Publish;
  closeRoom: CloseRoom;
  log: Logger;
}

/** 방 생성·입장·준비·나가기와 연결 끊김 처리 */
export function registerRoomHandlers({
  socket,
  rooms,
  games,
  connections,
  playerSockets,
  publish,
  closeRoom,
  log,
}: Deps): void {
  /** 방에 들어온 소켓의 세션을 기록하고 방 상태를 알린다. */
  const enterRoom = (result: RoomEntryResult): RoomEntryResult => {
    socket.data.session = { roomCode: result.room.roomCode, playerId: result.playerId };
    playerSockets.bind(result.playerId, socket);
    void socket.join([result.room.roomCode, playerChannel(result.playerId)]);
    publish(result.room.roomCode);
    return result;
  };

  socket.on(
    EVENTS.ROOM_CREATE,
    handleWithAck<RoomEntryResult>(log, EVENTS.ROOM_CREATE, (payload) => {
      const input = parsePayload(createRoomSchema, payload);
      assertNotInRoom(socket, rooms);
      return enterRoom(rooms.createRoom(input));
    }),
  );

  socket.on(
    EVENTS.ROOM_JOIN,
    handleWithAck<RoomEntryResult>(log, EVENTS.ROOM_JOIN, (payload) => {
      const input = parsePayload(joinRoomSchema, payload);
      assertNotInRoom(socket, rooms);
      return enterRoom(rooms.joinRoom(input));
    }),
  );

  socket.on(
    EVENTS.PLAYER_READY,
    handleWithAck<RoomSnapshot>(log, EVENTS.PLAYER_READY, (payload) => {
      const { ready } = parsePayload(readySchema, payload);
      const session = requireSession(socket, rooms);
      const room = rooms.setGuestReady(session, ready);
      publish(session.roomCode);
      return room;
    }),
  );

  socket.on(
    EVENTS.ROOM_LEAVE,
    handleWithAck<EmptyPayload>(log, EVENTS.ROOM_LEAVE, () => {
      const session = requireSession(socket, rooms);
      connections.forgetPlayer(session);
      // 게임 중에 나가면 남은 사람의 승리로 게임을 끝내고, 방이 닫히기 전에 결과를 먼저 알린다.
      if (games.handlePlayerLeaving(session)) {
        publish(session.roomCode);
      }
      const outcome = rooms.leaveRoom(session);
      socket.data.session = undefined;
      playerSockets.releaseIf(session.playerId, socket);
      void socket.leave(playerChannel(session.playerId));
      void socket.leave(session.roomCode);

      if (outcome.type === "closed") {
        connections.forgetRoom(session.roomCode);
        closeRoom(session.roomCode, "HOST_LEFT");
      } else {
        publish(session.roomCode);
      }
      return {};
    }),
  );

  socket.on("disconnect", () => {
    const session = socket.data.session;
    if (!session) return;
    // 같은 자리로 새 소켓이 이미 들어왔다면(새로고침) 이 끊김은 무시한다.
    if (!playerSockets.releaseIf(session.playerId, socket)) return;
    connections.playerDisconnected(session);
  });
}
