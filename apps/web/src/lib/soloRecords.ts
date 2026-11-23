// apps/web/src/lib/soloRecords.ts

import type { BotDifficulty, GameMode } from "@word-battle/shared";

/**
 * 혼자 연습하기 기록. 이 기기(브라우저)의 localStorage 에만 남는다.
 * 모드·난이도마다 승/패/무와 연승 기록을 따로 센다.
 * 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)에서는 기록만 남지 않고 게임은 그대로 된다.
 */

const KEY = "word-battle:solo-records";
/** 같은 게임을 두 번 세지 않으려고 기억해 두는 최근 게임 수 */
const RECENT_GAME_LIMIT = 30;

export type SoloOutcome = "WIN" | "LOSS" | "DRAW";

export interface SoloRecord {
  wins: number;
  losses: number;
  draws: number;
  /** 지금 이어지고 있는 연승 */
  streak: number;
  /** 가장 길었던 연승 */
  bestStreak: number;
}

interface StoredRecords {
  records: Record<string, SoloRecord>;
  recentGameIds: string[];
}

export const EMPTY_RECORD: SoloRecord = { wins: 0, losses: 0, draws: 0, streak: 0, bestStreak: 0 };

function recordKey(mode: GameMode, difficulty: BotDifficulty): string {
  return `${mode}:${difficulty}`;
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is SoloRecord {
  if (typeof value !== "object" || value === null) return false;
  const r = value as Record<string, unknown>;
  return isCount(r.wins) && isCount(r.losses) && isCount(r.draws) && isCount(r.streak) && isCount(r.bestStreak);
}

function load(): StoredRecords {
  const empty: StoredRecords = { records: {}, recentGameIds: [] };
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return empty;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return empty;
    const data = parsed as Record<string, unknown>;

    const records: Record<string, SoloRecord> = {};
    if (typeof data.records === "object" && data.records !== null) {
      for (const [key, value] of Object.entries(data.records as Record<string, unknown>)) {
        if (isRecord(value)) records[key] = value;
      }
    }
    const recentGameIds = Array.isArray(data.recentGameIds)
      ? data.recentGameIds.filter((id): id is string => typeof id === "string").slice(-RECENT_GAME_LIMIT)
      : [];
    return { records, recentGameIds };
  } catch {
    return empty;
  }
}

function save(data: StoredRecords): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // 저장할 수 없는 환경: 기록만 남지 않는다.
  }
}

/** 모드·난이도의 지금까지 기록 */
export function readSoloRecord(mode: GameMode, difficulty: BotDifficulty): SoloRecord {
  return load().records[recordKey(mode, difficulty)] ?? EMPTY_RECORD;
}

export interface RecordedResult {
  record: SoloRecord;
  /** 이번 판으로 최고 연승을 새로 썼는지 */
  newBestStreak: boolean;
}

/**
 * 끝난 게임 하나를 기록한다. 같은 게임 ID 는 한 번만 센다
 * (화면이 다시 그려지거나 새로고침으로 결과를 다시 볼 때 두 번 세지 않도록).
 */
export function recordSoloResult(
  gameId: string,
  mode: GameMode,
  difficulty: BotDifficulty,
  outcome: SoloOutcome,
): RecordedResult {
  const data = load();
  const key = recordKey(mode, difficulty);
  const current = data.records[key] ?? EMPTY_RECORD;
  if (data.recentGameIds.includes(gameId)) return { record: current, newBestStreak: false };

  const streak = outcome === "WIN" ? current.streak + 1 : 0;
  const next: SoloRecord = {
    wins: current.wins + (outcome === "WIN" ? 1 : 0),
    losses: current.losses + (outcome === "LOSS" ? 1 : 0),
    draws: current.draws + (outcome === "DRAW" ? 1 : 0),
    streak,
    bestStreak: Math.max(current.bestStreak, streak),
  };
  save({
    records: { ...data.records, [key]: next },
    recentGameIds: [...data.recentGameIds, gameId].slice(-RECENT_GAME_LIMIT),
  });
  return { record: next, newBestStreak: streak > current.bestStreak };
}

/** "3승 1패" 처럼 짧게. 무승부가 있을 때만 무를 붙인다. */
export function formatRecord(record: SoloRecord): string {
  const parts = [`${record.wins}승`, `${record.losses}패`];
  if (record.draws > 0) parts.push(`${record.draws}무`);
  return parts.join(" ");
}
