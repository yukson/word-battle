// apps/server/src/transport/socket/handlers/sessionHandlers.ts

import { ERROR_CODES, EVENTS, resumeSchema, type ResumeResult } from "@word-battle/shared";
import type { ConnectionService } from "../../../application/ConnectionService";
import type { GameService } from "../../../application/GameService";
import type { RoomService } from "../../../application/RoomService";
import { DomainError } from "../../../domain/errors";
import type { Logger } from "../../../infra/logger";
import { handleWithAck } from "../handleWithAck";
import { parsePayload } from "../payload";
import type { PlayerSockets } from "../PlayerSockets";
import { playerChannel } from "../publish";
import { getValidSession } from "../session";
import type { AppSocket } from "../types";

interface Deps {
  socket: AppSocket;
  rooms: RoomService;
  games: GameService;
  connections: ConnectionService;
  playerSockets: PlayerSockets;
  log: Logger;
}

/** 새로고침·재연결 후 이전 자리로 돌아가기 (기획서 §5.2, §10 game:resume) */
export function registerSessionHandlers({ socket, rooms, games, connections, playerSockets, log }: Deps): void {
  socket.on(
    EVENTS.SESSION_RESUME,
    handleWithAck<ResumeResult>(log, EVENTS.SESSION_RESUME, (payload) => {
      const input = parsePayload(resumeSchema, payload);

      const current = getValidSession(socket, rooms);
      if (current && (current.roomCode !== input.roomCode || current.playerId !== input.playerId)) {
        throw new DomainError(ERROR_CODES.ALREADY_IN_ROOM, "이미 다른 방에 참여 중이에요.");
      }

      rooms.resume(input);
      const ref = { roomCode: input.roomCode, playerId: input.playerId };

      // 같은 자리를 쓰던 다른 탭·기기는 밀려난다.
      const previous = playerSockets.bind(input.playerId, socket);
      if (previous) {
        previous.data.session = undefined;
        previous.emit(EVENTS.SESSION_REPLACED, {});
        // disconnect(true)는 연결을 바로 끊어 안내가 전달되지 않을 수 있다.
        // 인자 없이 끊으면 안내 다음 순서로 끊김 신호가 가므로 안내가 먼저 도착한다.
        previous.disconnect();
      }

      socket.data.session = ref;
      void socket.join([input.roomCode, playerChannel(input.playerId)]);
      connections.playerResumed(ref);

      const room = rooms.snapshot(input.roomCode);
      if (!room) {
        // 돌아오는 순간 상대 승리 확정과 함께 방이 정리된 경우
        socket.data.session = undefined;
        throw new DomainError(ERROR_CODES.SESSION_INVALID, "이전 방이 더 이상 없어요.");
      }
      return { playerId: input.playerId, room, game: games.viewFor(input.roomCode, input.playerId) };
    }),
  );
}
