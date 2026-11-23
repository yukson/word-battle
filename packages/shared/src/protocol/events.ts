// packages/shared/src/protocol/events.ts

import { z } from "zod";
import type { GameView, LetterSubmitPayload, WordSubmitPayload } from "./game";
import type { ResumePayload, ResumeResult } from "./session";
import type {
  CreateRoomPayload,
  EmptyPayload,
  JoinRoomPayload,
  ReadyPayload,
  RoomClosedPayload,
  RoomEntryResult,
  RoomSnapshot,
} from "./room";
import type { Result } from "./result";

/**
 * Socket.IO 이벤트 계약(클라이언트/서버 공용).
 *
 * 게임 진행은 기획서 §10의 개별 알림 이벤트(round:letter-status, round:letters-reveal,
 * round:ended, game:ended 등) 대신 플레이어별 `game:state` 스냅샷 하나로 전달한다.
 * 각 알림은 스냅샷의 phase·letters·lastResult·final 변화로 표현되며,
 * 이렇게 하면 이벤트를 하나 놓쳐도 다음 스냅샷으로 화면이 맞춰지고 재접속 복구(5단계)에도 그대로 쓸 수 있다.
 */

// ---- system:ping ---------------------------------------------------------

export const pingPayloadSchema = z.object({
  /** 클라이언트가 보낸 시각(ms, epoch). RTT 확인용 에코. */
  clientTime: z.number(),
});

export type PingPayload = z.infer<typeof pingPayloadSchema>;

export interface PingResponse {
  /** 요청에 담겨 온 값을 그대로 돌려준다. */
  clientTime: number;
  /** 서버 시각(ms, epoch). */
  serverTime: number;
}

// ---- 이벤트 맵 -----------------------------------------------------------

/** 응답(ack) 콜백 타입 */
export type Ack<T> = (result: Result<T>) => void;

/**
 * 클라이언트 → 서버.
 * 클라이언트 쪽에서는 payload 타입을 엄격히 강제하고,
 * 서버는 신뢰하지 않고 `unknown`으로 받아 zod로 다시 검증한다.
 */
export interface ClientToServerEvents {
  "system:ping": (payload: PingPayload, ack: Ack<PingResponse>) => void;
  "room:create": (payload: CreateRoomPayload, ack: Ack<RoomEntryResult>) => void;
  "room:join": (payload: JoinRoomPayload, ack: Ack<RoomEntryResult>) => void;
  "room:leave": (payload: EmptyPayload, ack: Ack<EmptyPayload>) => void;
  "player:ready": (payload: ReadyPayload, ack: Ack<RoomSnapshot>) => void;
  "game:start": (payload: EmptyPayload, ack: Ack<GameView>) => void;
  "round:letter-submit": (payload: LetterSubmitPayload, ack: Ack<GameView>) => void;
  "round:word-submit": (payload: WordSubmitPayload, ack: Ack<GameView>) => void;
  /** 새로고침·재연결 후 이전 자리로 돌아간다 (기획서 §5.2) */
  "session:resume": (payload: ResumePayload, ack: Ack<ResumeResult>) => void;
}

export interface ServerToClientEvents {
  /** 연결 직후 서버가 보내는 안내 이벤트 (연결 확인용) */
  "system:welcome": (payload: { serverTime: number }) => void;
  /** 방 상태가 바뀔 때마다 방 안의 모든 플레이어에게 전달된다. */
  "room:state": (room: RoomSnapshot) => void;
  /** 방장이 나가 방이 닫혔을 때 남은 플레이어에게 전달된다. */
  "room:closed": (payload: RoomClosedPayload) => void;
  /** 게임 상태가 바뀔 때마다 플레이어마다 자기 시점의 상태가 전달된다. */
  "game:state": (game: GameView) => void;
  /** 같은 자리로 다른 탭·기기가 재접속해 이 연결이 밀려났을 때 */
  "session:replaced": (payload: EmptyPayload) => void;
}

export interface InterServerEvents {}

export interface SocketData {}

/** 이벤트 이름 상수 (오타 방지) */
export const EVENTS = {
  SYSTEM_PING: "system:ping",
  SYSTEM_WELCOME: "system:welcome",
  ROOM_CREATE: "room:create",
  ROOM_JOIN: "room:join",
  ROOM_LEAVE: "room:leave",
  ROOM_STATE: "room:state",
  ROOM_CLOSED: "room:closed",
  PLAYER_READY: "player:ready",
  GAME_START: "game:start",
  GAME_STATE: "game:state",
  LETTER_SUBMIT: "round:letter-submit",
  WORD_SUBMIT: "round:word-submit",
  SESSION_RESUME: "session:resume",
  SESSION_REPLACED: "session:replaced",
} as const;
