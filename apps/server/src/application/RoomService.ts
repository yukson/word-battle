// apps/server/src/application/RoomService.ts

import { createHash, timingSafeEqual } from "node:crypto";
import {
  ERROR_CODES,
  type CreateRoomInput,
  type JoinRoomInput,
  type ResumeInput,
  type RoomEntryResult,
  type RoomSnapshot,
} from "@word-battle/shared";
import { DomainError } from "../domain/errors";
import { BOT_PROFILES } from "../domain/game/bot";
import {
  addGuest,
  createRoom,
  findPlayer,
  isBot,
  isHost,
  removeGuest,
  setConnected,
  setGuestReady,
  toSnapshot,
  type Player,
  type Room,
} from "../domain/room/room";
import type { IdGenerator } from "../infra/ids";
import type { RoomStore } from "../infra/store/RoomStore";

/** 방 안의 특정 플레이어를 가리키는 값. 소켓 세션에 저장된다. */
export interface PlayerRef {
  roomCode: string;
  playerId: string;
}

export type LeaveOutcome =
  | { type: "closed"; roomCode: string }
  | { type: "left"; room: RoomSnapshot };

const MAX_ROOM_CODE_ATTEMPTS = 50;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** 길이가 같을 때만 비교하고, 비교 시간이 내용에 따라 달라지지 않게 한다. */
function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

/** 방 생성·입장·준비·나가기 유스케이스. 전송 계층(Socket.IO)에는 의존하지 않는다. */
export class RoomService {
  private readonly store: RoomStore;
  private readonly ids: IdGenerator;

  constructor(store: RoomStore, ids: IdGenerator) {
    this.store = store;
    this.ids = ids;
  }

  /** botDifficulty 가 있으면 AI 상대가 게스트 자리에 앉은 혼자 연습하기 방을 만든다. */
  createRoom(input: Omit<CreateRoomInput, "botDifficulty"> & Partial<Pick<CreateRoomInput, "botDifficulty">>): RoomEntryResult {
    const roomCode = this.issueRoomCode();
    const { player: host, token } = this.newPlayer(input.nickname);
    const difficulty = input.botDifficulty ?? null;
    const room = createRoom({
      roomCode,
      mode: input.mode,
      targetScore: input.targetScore,
      hintEnabled: input.hintEnabled,
      host,
      bot: difficulty === null ? null : this.newBot(difficulty),
    });
    this.store.save(room);
    return this.entryResult(room, host, token);
  }

  joinRoom(input: JoinRoomInput): RoomEntryResult {
    const room = this.store.get(input.roomCode);
    if (!room) {
      throw new DomainError(ERROR_CODES.ROOM_NOT_FOUND, "존재하지 않는 방이에요. 방 코드를 다시 확인해 주세요.");
    }
    const { player: guest, token } = this.newPlayer(input.nickname);
    addGuest(room, guest);
    return this.entryResult(room, guest, token);
  }

  setGuestReady(ref: PlayerRef, ready: boolean): RoomSnapshot {
    const room = this.requireRoom(ref);
    setGuestReady(room, ref.playerId, ready);
    return toSnapshot(room);
  }

  /** 게스트가 나가면 자리가 비고, 방장이 나가면 방이 닫힌다. */
  leaveRoom(ref: PlayerRef): LeaveOutcome {
    const room = this.requireRoom(ref);
    if (!findPlayer(room, ref.playerId)) {
      throw new DomainError(ERROR_CODES.NOT_IN_ROOM, "참여 중인 방이 없어요.");
    }

    if (isHost(room, ref.playerId)) {
      this.store.delete(room.roomCode);
      return { type: "closed", roomCode: room.roomCode };
    }

    removeGuest(room, ref.playerId);
    return { type: "left", room: toSnapshot(room) };
  }

  /** 연결이 끊긴 플레이어를 표시하고 재접속 마감 시각을 기록한다. 방이나 플레이어가 이미 없으면 null. */
  markDisconnected(ref: PlayerRef, reconnectDeadline: number): RoomSnapshot | null {
    const room = this.store.get(ref.roomCode);
    if (!room || !findPlayer(room, ref.playerId)) return null;
    setConnected(room, ref.playerId, false, reconnectDeadline);
    return toSnapshot(room);
  }

  /**
   * 재접속: 방 코드·플레이어 ID·토큰이 맞으면 같은 자리로 돌려보낸다 (기획서 §5.2).
   * 실패 사유는 모두 SESSION_INVALID 로 돌려주어 어떤 값이 틀렸는지 드러내지 않는다.
   */
  resume(input: ResumeInput): RoomSnapshot {
    const room = this.store.get(input.roomCode);
    const player = room ? findPlayer(room, input.playerId) : undefined;
    if (!room || !player || isBot(room, player.playerId)) {
      throw new DomainError(ERROR_CODES.SESSION_INVALID, "이전 방이나 자리가 더 이상 없어요.");
    }
    if (!sameHash(player.reconnectTokenHash, hashToken(input.reconnectToken))) {
      throw new DomainError(ERROR_CODES.SESSION_INVALID, "이전 방이나 자리가 더 이상 없어요.");
    }
    if (player.forfeited) {
      throw new DomainError(ERROR_CODES.SESSION_INVALID, "재접속 시간이 지나 이전 게임으로 돌아갈 수 없어요.");
    }
    setConnected(room, input.playerId, true);
    return toSnapshot(room);
  }

  /** 방의 현재 스냅샷. 방이 없으면 null. */
  snapshot(roomCode: string): RoomSnapshot | null {
    const room = this.store.get(roomCode);
    return room ? toSnapshot(room) : null;
  }

  /** 세션이 가리키는 방·플레이어가 아직 유효한지 확인한다. */
  hasPlayer(ref: PlayerRef): boolean {
    const room = this.store.get(ref.roomCode);
    return room !== undefined && findPlayer(room, ref.playerId) !== undefined;
  }

  private requireRoom(ref: PlayerRef): Room {
    const room = this.store.get(ref.roomCode);
    if (!room) {
      throw new DomainError(ERROR_CODES.NOT_IN_ROOM, "참여 중인 방이 없어요.");
    }
    return room;
  }

  /** 새 플레이어. 재접속 토큰은 원문을 한 번만 돌려주고 서버에는 해시만 남긴다. */
  private newPlayer(nickname: string): { player: Player; token: string } {
    const token = this.ids.reconnectToken();
    return {
      token,
      player: {
        playerId: this.ids.playerId(),
        nickname,
        ready: false,
        connected: true,
        reconnectTokenHash: hashToken(token),
        reconnectDeadline: null,
        forfeited: false,
      },
    };
  }

  /**
   * AI 상대. 소켓이 없으므로 항상 연결·준비 상태로 두고,
   * 재접속 토큰은 아무도 모르는 값의 해시라서 이 자리로 재접속할 수 없다.
   */
  private newBot(difficulty: NonNullable<CreateRoomInput["botDifficulty"]>): {
    player: Player;
    bot: { playerId: string; difficulty: NonNullable<CreateRoomInput["botDifficulty"]> };
  } {
    const playerId = this.ids.playerId();
    return {
      bot: { playerId, difficulty },
      player: {
        playerId,
        nickname: BOT_PROFILES[difficulty].nickname,
        ready: true,
        connected: true,
        reconnectTokenHash: hashToken(this.ids.reconnectToken()),
        reconnectDeadline: null,
        forfeited: false,
      },
    };
  }

  private entryResult(room: Room, player: Player, token: string): RoomEntryResult {
    return {
      playerId: player.playerId,
      reconnectToken: token,
      room: toSnapshot(room),
    };
  }

  private issueRoomCode(): string {
    for (let attempt = 0; attempt < MAX_ROOM_CODE_ATTEMPTS; attempt += 1) {
      const code = this.ids.roomCode();
      if (!this.store.has(code)) return code;
    }
    throw new Error("사용 가능한 방 코드를 만들지 못했습니다.");
  }
}
