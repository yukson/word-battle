// packages/shared/src/protocol/session.ts

import { z } from "zod";
import type { GameView } from "./game";
import { roomCodeSchema, type RoomSnapshot } from "./room";

/** 재접속 요청: 방 코드 + 내 플레이어 ID + 입장할 때 받은 재접속 토큰 */
export const resumeSchema = z.object({
  roomCode: roomCodeSchema,
  playerId: z.string().min(1).max(100),
  reconnectToken: z.string().min(1).max(200),
});

export type ResumePayload = z.input<typeof resumeSchema>;
export type ResumeInput = z.output<typeof resumeSchema>;

/** 재접속 성공 시 화면을 복구하는 데 필요한 상태 (기획서 §10 game:resume) */
export interface ResumeResult {
  playerId: string;
  room: RoomSnapshot;
  /** 진행 중이거나 막 끝난 게임이 있으면 내 시점의 게임 상태 */
  game: GameView | null;
}
