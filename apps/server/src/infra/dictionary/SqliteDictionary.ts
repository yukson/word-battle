// apps/server/src/infra/dictionary/SqliteDictionary.ts

import { DatabaseSync, type StatementSync } from "node:sqlite";
import type { GameMode } from "@word-battle/shared";
import type { Dictionary, RankedWord } from "../../domain/dictionary/Dictionary";

export type DictionaryLanguage = "en" | "ko";

export const LANGUAGE_OF_MODE: Record<GameMode, DictionaryLanguage> = {
  EN: "en",
  KO_CONSONANT: "ko",
  KO_VOWEL: "ko",
};

export interface DictionarySourceRow {
  name: string;
  lang: DictionaryLanguage;
  url: string;
  license: string;
  version: string;
  fetched_at: string;
}

/**
 * dictionary-builder 가 만든 SQLite 사전 파일을 읽기 전용으로 연다.
 * Node.js 내장 SQLite(node:sqlite)를 써서 별도 네이티브 빌드 도구가 필요 없다.
 */
export class SqliteDictionary implements Dictionary {
  private readonly db: DatabaseSync;
  private readonly hasStatement: StatementSync;
  private readonly wordsForStatement: StatementSync;
  private readonly wordsByFrequencyStatement: StatementSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path, { readOnly: true });
    this.hasStatement = this.db.prepare("SELECT 1 AS found FROM word WHERE lang = ? AND word_key = ? LIMIT 1");
    this.wordsForStatement = this.db.prepare(
      `SELECT w.word_key AS word_key
         FROM word_combo c JOIN word w ON w.id = c.word_id
        WHERE c.mode = ? AND c.front = ? AND c.back = ?`,
    );
    // 빈도 순위 열이 없는 예전 사전 파일이면 길이·가나다순으로만 정렬한다.
    const hasRank = this.db
      .prepare("PRAGMA table_info(word)")
      .all()
      .some((row) => row.name === "freq_rank");
    this.wordsByFrequencyStatement = this.db.prepare(
      `SELECT w.word_key AS word_key, ${hasRank ? "w.freq_rank" : "NULL"} AS freq_rank
         FROM word_combo c JOIN word w ON w.id = c.word_id
        WHERE c.mode = ? AND c.front = ? AND c.back = ?
        ORDER BY ${hasRank ? "w.freq_rank IS NULL, w.freq_rank," : ""} length(w.word_key), w.word_key`,
    );
  }

  has(mode: GameMode, wordKey: string): boolean {
    return this.hasStatement.get(LANGUAGE_OF_MODE[mode], wordKey) !== undefined;
  }

  wordsFor(mode: GameMode, front: string, back: string): readonly string[] {
    return this.wordsForStatement.all(mode, front, back).map((row) => String(row.word_key));
  }

  wordsByFrequency(mode: GameMode, front: string, back: string): readonly RankedWord[] {
    return this.wordsByFrequencyStatement.all(mode, front, back).map((row) => ({
      key: String(row.word_key),
      rank: row.freq_rank === null || row.freq_rank === undefined ? null : Number(row.freq_rank),
    }));
  }

  wordCount(language: DictionaryLanguage): number {
    const row = this.db.prepare("SELECT COUNT(*) AS n FROM word WHERE lang = ?").get(language);
    return Number(row?.n ?? 0);
  }

  sources(): DictionarySourceRow[] {
    return this.db
      .prepare("SELECT name, lang, url, license, version, fetched_at FROM dict_source ORDER BY id")
      .all()
      .map((row) => ({
        name: String(row.name),
        lang: row.lang === "ko" ? "ko" : "en",
        url: String(row.url),
        license: String(row.license),
        version: String(row.version),
        fetched_at: String(row.fetched_at),
      }));
  }

  close(): void {
    this.db.close();
  }
}
