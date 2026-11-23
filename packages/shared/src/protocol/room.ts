// packages/shared/src/protocol/room.ts

import { z } from "zod";
import {
  BOT_DIFFICULTIES,
  GAME_MODES,
  NICKNAME_MAX_LENGTH,
  NICKNAME_MIN_LENGTH,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  TARGET_SCORE_DEFAULT,
  TARGET_SCORE_MAX,
  TARGET_SCORE_MIN,
  type BotDifficulty,
  type GameMode,
} from "../domain/constants";

// ---- 입력 스키마 ---------------------------------------------------------
// 사용자에게 그대로 보여 줄 수 있는 문구는 code: "custom" 이슈의 message 로 작성한다.

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const ROOM_CODE_PATTERN = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

/** 닉네임: NFC 정규화 → 앞뒤 공백 제거 → 1~10자(글자 수 기준). 금칙어 필터는 없다. */
export const nicknameSchema = z.string().transform((raw, ctx) => {
  const value = raw.normalize("NFC").trim();
  const length = Array.from(value).length;

  if (length < NICKNAME_MIN_LENGTH || length > NICKNAME_MAX_LENGTH) {
    ctx.addIssue({
      code: "custom",
      message: `닉네임은 ${NICKNAME_MIN_LENGTH}~${NICKNAME_MAX_LENGTH}자로 입력해 주세요.`,
    });
    return z.NEVER;
  }
  if (CONTROL_CHARACTERS.test(value)) {
    ctx.addIssue({ code: "custom", message: "닉네임에 사용할 수 없는 문자가 있어요." });
    return z.NEVER;
  }
  return value;
});

/** 방 코드: 앞뒤 공백 제거, 소문자는 대문자로 바꾼 뒤 형식을 검사한다. */
export const roomCodeSchema = z.string().transform((raw, ctx) => {
  const value = raw.trim().toUpperCase();
  if (!ROOM_CODE_PATTERN.test(value)) {
    ctx.addIssue({
      code: "custom",
      message: `방 코드는 영문 대문자와 숫자 ${ROOM_CODE_LENGTH}자리예요.`,
    });
    return z.NEVER;
  }
  return value;
});

export const createRoomSchema = z.object({
  nickname: nicknameSchema,
  mode: z.enum(GAME_MODES),
  targetScore: z.number().int().min(TARGET_SCORE_MIN).max(TARGET_SCORE_MAX).default(TARGET_SCORE_DEFAULT),
  /** 자주 쓰는 단어가 없는 조합에서 15초 뒤 정답을 회색으로 보여 줄지. 기본은 끔. */
  hintEnabled: z.boolean().default(false),
  /** 혼자 연습하기: AI 상대의 난이도. null 이면 친구와 대결하는 일반 방이다. */
  botDifficulty: z.enum(BOT_DIFFICULTIES).nullable().default(null),
});

export const joinRoomSchema = z.object({
  roomCode: roomCodeSchema,
  nickname: nicknameSchema,
});

export const readySchema = z.object({
  ready: z.boolean(),
});

/** 클라이언트가 보내는 형태(검증 전) */
export type CreateRoomPayload = z.input<typeof createRoomSchema>;
export type JoinRoomPayload = z.input<typeof joinRoomSchema>;
export type ReadyPayload = z.input<typeof readySchema>;
/** 서버가 검증·정규화한 뒤의 형태 */
export type CreateRoomInput = z.output<typeof createRoomSchema>;
export type JoinRoomInput = z.output<typeof joinRoomSchema>;

// ---- 응답/상태 타입 ------------------------------------------------------

export type RoomStatus = "WAITING" | "PLAYING" | "FINISHED";

/** 클라이언트에 공개해도 되는 플레이어 정보 (재접속 토큰 등은 포함하지 않는다) */
export interface PlayerView {
  playerId: string;
  nickname: string;
  isHost: boolean;
  /** 게스트의 준비 상태. 방장은 준비가 필요 없으므로 항상 false. */
  ready: boolean;
  connected: boolean;
  /** 혼자 연습하기의 AI 상대인지 */
  isBot: boolean;
  /** 연결이 끊겼을 때 이 시각(서버 ms)까지 돌아오지 않으면 나간 것으로 처리된다. 연결 중이면 null. */
  reconnectDeadline: number | null;
}

/** 방 상태 스냅샷. 방이 바뀔 때마다 version 이 1씩 커진다. */
export interface RoomSnapshot {
  roomCode: string;
  version: number;
  mode: GameMode;
  targetScore: number;
  /** 15초 정답 힌트를 쓰는 방인지 (방을 만들 때 정하고 바꿀 수 없다) */
  hintEnabled: boolean;
  /** 혼자 연습하기 방이면 AI 상대의 난이도, 친구와 대결하는 방이면 null */
  botDifficulty: BotDifficulty | null;
  status: RoomStatus;
  players: PlayerView[];
  /** 방장이 게임을 시작할 수 있는 상태인지 (서버가 계산한다) */
  canStart: boolean;
}

/** 방 생성/입장 성공 응답 */
export interface RoomEntryResult {
  playerId: string;
  /** 재접속용 임시 토큰 (§5.2). 새로고침 후 같은 자리로 돌아올 때 쓴다. 서버는 해시만 보관한다. */
  reconnectToken: string;
  room: RoomSnapshot;
}

/** HOST_LEFT: 방장이 나감, HOST_DISCONNECTED: 방장이 30초 안에 돌아오지 않음 */
export type RoomClosedReason = "HOST_LEFT" | "HOST_DISCONNECTED";

export interface RoomClosedPayload {
  roomCode: string;
  reason: RoomClosedReason;
}

export type EmptyPayload = Record<string, never>;
