// apps/server/src/infra/store/RoomStore.ts

import type { Room } from "../../domain/room/room";

/** 방 저장소 인터페이스. 지금은 인메모리 구현만 있고, 이후 다른 저장소로 교체할 수 있다. */
export interface RoomStore {
  get(roomCode: string): Room | undefined;
  has(roomCode: string): boolean;
  save(room: Room): void;
  delete(roomCode: string): void;
  size(): number;
}
