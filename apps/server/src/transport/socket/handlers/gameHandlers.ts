// apps/server/src/transport/socket/handlers/gameHandlers.ts

import {
  EVENTS,
  letterSubmitSchema,
  wordSubmitSchema,
  type GameView,
} from "@word-battle/shared";
import type { GameService } from "../../../application/GameService";
import type { RoomService } from "../../../application/RoomService";
import type { Logger } from "../../../infra/logger";
import { handleWithAck } from "../handleWithAck";
import { parsePayload } from "../payload";
import { requireSession } from "../session";
import type { AppSocket } from "../types";

interface Deps {
  socket: AppSocket;
  rooms: RoomService;
  games: GameService;
  log: Logger;
}

/**
 * 게임 시작·글자 제출·단어 제출.
 * 상태가 바뀌면 GameService 가 알리고, 발행기(publish)가 플레이어별 game:state 를 보낸다.
 * 요청한 사람에게는 ack 로도 최신 상태를 돌려준다.
 */
export function registerGameHandlers({ socket, rooms, games, log }: Deps): void {
  socket.on(
    EVENTS.GAME_START,
    handleWithAck<GameView>(log, EVENTS.GAME_START, () => {
      const session = requireSession(socket, rooms);
      return games.startGame(session);
    }),
  );

  socket.on(
    EVENTS.LETTER_SUBMIT,
    handleWithAck<GameView>(log, EVENTS.LETTER_SUBMIT, (payload) => {
      const input = parsePayload(letterSubmitSchema, payload);
      const session = requireSession(socket, rooms);
      return games.submitLetter(session, input);
    }),
  );

  socket.on(
    EVENTS.WORD_SUBMIT,
    handleWithAck<GameView>(log, EVENTS.WORD_SUBMIT, (payload) => {
      const input = parsePayload(wordSubmitSchema, payload);
      const session = requireSession(socket, rooms);
      return games.submitWord(session, input);
    }),
  );
}
