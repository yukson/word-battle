// apps/server/src/domain/room/room.ts

import {
  ERROR_CODES,
  MAX_PLAYERS,
  type GameMode,
  type RoomSnapshot,
  type RoomStatus,
} from "@word-battle/shared";
import { DomainError } from "../errors";
import type { RoomBot } from "../game/bot";
import type { Game } from "../game/types";

/** 서버 내부에서만 쓰는 플레이어 정보. 재접속 토큰은 해시로만 보관하고 스냅샷에 넣지 않는다. */
export interface Player {
  playerId: string;
  nickname: string;
  /** 게스트의 준비 상태. 방장은 준비가 필요 없다. */
  ready: boolean;
  connected: boolean;
  /** 재접속 토큰의 SHA-256 해시(16진수) */
  reconnectTokenHash: string;
  /** 연결이 끊겼을 때 이 시각까지 돌아와야 한다. 연결 중이면 null. */
  reconnectDeadline: number | null;
  /** 게임 중 재접속 시간이 지나 기권한 상태 (상대도 끊겨 있어 결과를 아직 확정하지 못한 경우) */
  forfeited: boolean;
}

export interface Room {
  roomCode: string;
  hostPlayerId: string;
  mode: GameMode;
  targetScore: number;
  /** 15초 정답 힌트 사용 여부 */
  hintEnabled: boolean;
  /** 혼자 연습하기 방의 AI 상대. 친구와 대결하는 방이면 null. AI 는 항상 연결·준비 상태다. */
  bot: RoomBot | null;
  status: RoomStatus;
  /** 항상 방장이 첫 번째, 게스트가 있으면 두 번째 */
  players: Player[];
  /** 방이 바뀔 때마다 1씩 증가한다. 클라이언트가 오래된 상태를 무시하는 데 쓴다. */
  version: number;
  /** 진행 중이거나 마지막으로 끝난 게임 */
  game: Game | null;
}

export function createRoom(args: {
  roomCode: string;
  mode: GameMode;
  targetScore: number;
  hintEnabled: boolean;
  host: Player;
  /** 혼자 연습하기 방이면 AI 상대 자리 (게스트 자리에 앉는다) */
  bot?: { player: Player; bot: RoomBot } | null;
}): Room {
  return {
    roomCode: args.roomCode,
    hostPlayerId: args.host.playerId,
    mode: args.mode,
    targetScore: args.targetScore,
    hintEnabled: args.hintEnabled,
    bot: args.bot?.bot ?? null,
    status: "WAITING",
    players: args.bot ? [args.host, args.bot.player] : [args.host],
    version: 1,
    game: null,
  };
}

export function findPlayer(room: Room, playerId: string): Player | undefined {
  return room.players.find((player) => player.playerId === playerId);
}

export function isHost(room: Room, playerId: string): boolean {
  return room.hostPlayerId === playerId;
}

export function isBot(room: Room, playerId: string): boolean {
  return room.bot?.playerId === playerId;
}

/** 게임이 진행 중이 아닌 방 (대기 중이거나 게임이 끝나 재대결을 기다리는 중) */
function isIdle(room: Room): boolean {
  return room.status === "WAITING" || room.status === "FINISHED";
}

/** 게스트 입장. 입장 불가 사유를 기획서 §3.3 순서(시작됨 → 가득 참)로 검사한다. */
export function addGuest(room: Room, guest: Player): void {
  if (room.status !== "WAITING") {
    throw new DomainError(ERROR_CODES.ROOM_ALREADY_STARTED, "이미 게임이 시작된 방이에요.");
  }
  if (room.players.length >= MAX_PLAYERS) {
    throw new DomainError(ERROR_CODES.ROOM_FULL, "방이 가득 찼어요.");
  }
  room.players.push(guest);
  room.version += 1;
}

/** 게스트를 내보낸다. 혼자 남은 방은 다시 대기 상태가 되어 새 게스트를 받을 수 있다. */
export function removeGuest(room: Room, playerId: string): void {
  room.players = room.players.filter(
    (player) => player.playerId !== playerId || isHost(room, playerId),
  );
  room.status = "WAITING";
  room.version += 1;
}

/** 게스트의 준비 상태 변경. 방장은 준비가 필요 없으므로 허용하지 않는다. */
export function setGuestReady(room: Room, playerId: string, ready: boolean): void {
  const player = findPlayer(room, playerId);
  if (!player) {
    throw new DomainError(ERROR_CODES.NOT_IN_ROOM, "참여 중인 방이 없어요.");
  }
  if (isHost(room, playerId)) {
    throw new DomainError(ERROR_CODES.NOT_ALLOWED, "방장은 준비하지 않아도 돼요.");
  }
  if (!isIdle(room)) {
    throw new DomainError(ERROR_CODES.NOT_ALLOWED, "게임 중에는 준비 상태를 바꿀 수 없어요.");
  }
  player.ready = ready;
  room.version += 1;
}

/** 연결 상태 변경. 끊길 때는 재접속 마감 시각을 함께 기록한다. */
export function setConnected(
  room: Room,
  playerId: string,
  connected: boolean,
  reconnectDeadline: number | null = null,
): void {
  const player = findPlayer(room, playerId);
  if (!player) return;
  player.connected = connected;
  player.reconnectDeadline = connected ? null : reconnectDeadline;
  room.version += 1;
}

/**
 * 방장이 게임을 시작할 수 있는 상태:
 * 대기 중(또는 게임이 끝난 뒤), 2명 모두 연결됨, 게스트가 준비 완료
 */
export function canStart(room: Room): boolean {
  if (!isIdle(room) || room.players.length !== MAX_PLAYERS) return false;
  return (
    room.players.every((player) => player.connected) &&
    room.players.every((player) => isHost(room, player.playerId) || player.ready)
  );
}

/** 클라이언트에 보내는 공개용 스냅샷 */
export function toSnapshot(room: Room): RoomSnapshot {
  return {
    roomCode: room.roomCode,
    version: room.version,
    mode: room.mode,
    targetScore: room.targetScore,
    hintEnabled: room.hintEnabled,
    botDifficulty: room.bot?.difficulty ?? null,
    status: room.status,
    players: room.players.map((player) => ({
      playerId: player.playerId,
      nickname: player.nickname,
      isHost: isHost(room, player.playerId),
      ready: isHost(room, player.playerId) ? false : player.ready,
      connected: player.connected,
      isBot: isBot(room, player.playerId),
      reconnectDeadline: player.reconnectDeadline,
    })),
    canStart: canStart(room),
  };
}
