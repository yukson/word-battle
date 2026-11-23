// packages/dictionary-builder/src/writeDictionary.ts

import { DatabaseSync } from "node:sqlite";
import {
  MIN_WORD_LENGTH,
  edgeLettersOf,
  normalizeWord,
  wordLength,
  type GameMode,
} from "@word-battle/shared";
import type { BuildStats, Language, WordBatch } from "./types";

/** 언어별로 조합 인덱스를 만들 게임 모드 (한글 단어 하나로 자음·모음 모드 모두 쓴다) */
const MODES_OF: Record<Language, GameMode[]> = {
  en: ["EN"],
  ko: ["KO_CONSONANT", "KO_VOWEL"],
};

/** 표제어 정규화·형식 검사에 쓰는 모드 (언어마다 하나) */
const NORMALIZE_MODE: Record<Language, GameMode> = {
  en: "EN",
  ko: "KO_CONSONANT",
};

export const SCHEMA_VERSION = "2";

const SCHEMA = `
  CREATE TABLE meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE dict_source (
    id         INTEGER PRIMARY KEY,
    name       TEXT NOT NULL,
    lang       TEXT NOT NULL CHECK (lang IN ('en', 'ko')),
    url        TEXT NOT NULL,
    license    TEXT NOT NULL,
    version    TEXT NOT NULL,
    fetched_at TEXT NOT NULL,
    note       TEXT NOT NULL
  );

  CREATE TABLE word (
    id        INTEGER PRIMARY KEY,
    lang      TEXT NOT NULL CHECK (lang IN ('en', 'ko')),
    word_key  TEXT NOT NULL,
    source_id INTEGER NOT NULL REFERENCES dict_source(id),
    -- 사용 빈도 순위(1이 가장 자주 쓰임). 빈도 목록에 없는 단어는 NULL. 무승부 예시 고르기에만 쓴다.
    freq_rank INTEGER,
    UNIQUE (lang, word_key)
  );

  CREATE TABLE word_combo (
    mode    TEXT NOT NULL CHECK (mode IN ('EN', 'KO_CONSONANT', 'KO_VOWEL')),
    front   TEXT NOT NULL,
    back    TEXT NOT NULL,
    word_id INTEGER NOT NULL REFERENCES word(id),
    PRIMARY KEY (mode, front, back, word_id)
  ) WITHOUT ROWID;
`;

/**
 * 표제어 목록을 정규화·정제해 SQLite 사전 파일을 만든다 (기획서 §11.2 3~9).
 * 이미 파일이 있으면 덮어쓰지 않도록 호출하는 쪽에서 새 경로를 준다.
 */
export function writeDictionary(outPath: string, batches: WordBatch[], builtAt: Date): BuildStats[] {
  const db = new DatabaseSync(outPath);
  try {
    db.exec("PRAGMA journal_mode = OFF");
    db.exec("PRAGMA synchronous = OFF");
    db.exec(SCHEMA);

    const insertSource = db.prepare(
      "INSERT INTO dict_source (name, lang, url, license, version, fetched_at, note) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    const insertWord = db.prepare(
      "INSERT OR IGNORE INTO word (lang, word_key, source_id) VALUES (?, ?, ?)",
    );
    const insertCombo = db.prepare(
      "INSERT OR IGNORE INTO word_combo (mode, front, back, word_id) VALUES (?, ?, ?, ?)",
    );
    const insertMeta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");

    const stats: BuildStats[] = [];

    const run = (): void => {
      insertMeta.run("schema_version", SCHEMA_VERSION);
      insertMeta.run("built_at", builtAt.toISOString());
      insertMeta.run("min_word_length", String(MIN_WORD_LENGTH));

      for (const batch of batches) {
        const { source } = batch;
        const language = source.language;
        const sourceId = insertSource.run(
          source.name,
          language,
          source.url,
          source.license,
          source.version,
          builtAt.toISOString(),
          source.note,
        ).lastInsertRowid;

        const stat: BuildStats = {
          language,
          source: source.name,
          read: 0,
          inserted: 0,
          skippedInvalid: 0,
          skippedTooShort: 0,
          duplicates: 0,
        };

        for (const raw of batch.words) {
          stat.read += 1;
          const normalized = normalizeWord(NORMALIZE_MODE[language], raw);
          if (!normalized.ok) {
            stat.skippedInvalid += 1;
            continue;
          }
          const key = normalized.key;
          if (wordLength(key) < MIN_WORD_LENGTH) {
            stat.skippedTooShort += 1;
            continue;
          }

          const result = insertWord.run(language, key, sourceId);
          if (Number(result.changes) === 0) {
            stat.duplicates += 1;
            continue;
          }
          stat.inserted += 1;

          for (const mode of MODES_OF[language]) {
            const edges = edgeLettersOf(mode, key);
            if (edges) insertCombo.run(mode, edges.front, edges.back, result.lastInsertRowid);
          }
        }
        stats.push(stat);
      }
    };

    // 모든 입력을 한 트랜잭션으로 넣는다 (수십만 건을 빠르게, 실패하면 전부 되돌린다).
    db.exec("BEGIN");
    try {
      run();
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
