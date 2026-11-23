// packages/dictionary-builder/src/frequency.ts

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { normalizeWord, type GameMode } from "@word-battle/shared";
import type { Language } from "./types";

/** 표제어 정규화에 쓰는 모드 (writeDictionary 와 같은 규칙) */
const NORMALIZE_MODE: Record<Language, GameMode> = {
  en: "EN",
  ko: "KO_CONSONANT",
};

/** 저장소에 함께 넣어 둔 빈도 목록 폴더 (data/frequency/README.md 에 출처 정리) */
export const FREQUENCY_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../data/frequency");

export const FREQUENCY_SOURCE = {
  name: "FrequencyWords (OpenSubtitles 2018)",
  url: "https://github.com/hermitdave/FrequencyWords",
  license: "CC BY-SA 4.0",
} as const;

/**
 * `단어 출현횟수` 형식(많이 나온 순)의 빈도 목록을 읽어 정규화한 단어 → 순위(1부터) 지도를 만든다.
 * 같은 단어가 여러 번 나오면(예: 대소문자 차이) 가장 높은 순위만 남긴다.
 */
export function parseFrequencyList(text: string, language: Language): Map<string, number> {
  const ranks = new Map<string, number>();
  let rank = 0;
  for (const line of text.split(/\r?\n/)) {
    const word = line.trim().split(/\s+/)[0];
    if (!word) continue;
    rank += 1;
    const normalized = normalizeWord(NORMALIZE_MODE[language], word);
    if (!normalized.ok || ranks.has(normalized.key)) continue;
    ranks.set(normalized.key, rank);
  }
  return ranks;
}

export function readFrequencyList(path: string, language: Language): Map<string, number> {
  return parseFrequencyList(readFileSync(path, "utf8"), language);
}

export interface FrequencyStats {
  language: Language;
  listed: number;
  matched: number;
}

/**
 * 사전 파일의 word 테이블에 사용 빈도 순위(freq_rank)를 채운다.
 * 예전에 만든 사전 파일(열이 없는 파일)에도 열을 추가해서 적용할 수 있다.
 * 다시 실행하면 기존 순위를 지우고 새로 채운다.
 */
export function applyFrequencyRanks(
  dbPath: string,
  lists: Partial<Record<Language, Map<string, number>>>,
  version: string,
): FrequencyStats[] {
  const db = new DatabaseSync(dbPath);
  try {
    const columns = db.prepare("PRAGMA table_info(word)").all().map((row) => String(row.name));
    if (columns.length === 0) throw new Error(`사전 파일에 word 테이블이 없습니다: ${dbPath}`);

    const stats: FrequencyStats[] = [];
    db.exec("BEGIN");
    try {
      if (!columns.includes("freq_rank")) db.exec("ALTER TABLE word ADD COLUMN freq_rank INTEGER");
      const reset = db.prepare("UPDATE word SET freq_rank = NULL WHERE lang = ?");
      const update = db.prepare("UPDATE word SET freq_rank = ? WHERE lang = ? AND word_key = ?");
      const setMeta = db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)");

      for (const language of ["en", "ko"] as const) {
        const ranks = lists[language];
        if (!ranks) continue;
        reset.run(language);
        let matched = 0;
        for (const [key, rank] of ranks) {
          matched += Number(update.run(rank, language, key).changes);
        }
        stats.push({ language, listed: ranks.size, matched });
      }

      setMeta.run("schema_version", "2");
      setMeta.run("frequency_source", `${FREQUENCY_SOURCE.name} — ${FREQUENCY_SOURCE.url} (${FREQUENCY_SOURCE.license})`);
      setMeta.run("frequency_version", version);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    db.exec("ANALYZE");
    return stats;
  } finally {
    db.close();
  }
}

/** 저장소에 들어 있는 영어·한국어 빈도 목록을 사전 파일에 적용한다. */
export function applyBundledFrequencyRanks(dbPath: string): FrequencyStats[] {
  return applyFrequencyRanks(
    dbPath,
    {
      en: readFrequencyList(resolve(FREQUENCY_DIR, "en_50k.txt"), "en"),
      ko: readFrequencyList(resolve(FREQUENCY_DIR, "ko_50k.txt"), "ko"),
    },
    "2018 50k",
  );
}
