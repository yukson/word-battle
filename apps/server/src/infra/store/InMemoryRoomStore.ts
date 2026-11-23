// apps/server/src/infra/store/InMemoryRoomStore.ts

import type { Room } from "../../domain/room/room";
import type { RoomStore } from "./RoomStore";

export class InMemoryRoomStore implements RoomStore {
  private readonly rooms = new Map<string, Room>();

  get(roomCode: string): Room | undefined {
    return this.rooms.get(roomCode);
  }

  has(roomCode: string): boolean {
    return this.rooms.has(roomCode);
  }

  save(room: Room): void {
    this.rooms.set(room.roomCode, room);
  }

  delete(roomCode: string): void {
    this.rooms.delete(roomCode);
  }

  size(): number {
    return this.rooms.size;
  }
}
