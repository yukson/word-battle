// apps/server/src/__tests__/dictionary.test.ts

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "../config/env";
import { loadDictionary } from "../infra/dictionary/loadDictionary";
import { SqliteDictionary } from "../infra/dictionary/SqliteDictionary";
import { createLogger } from "../infra/logger";

const log = createLogger({ nodeEnv: "test", logLevel: "silent" });
let dir: string;

/** 빌더와 같은 스키마로 작은 사전 파일을 만든다. */
function makeDictionary(
  path: string,
  rows: { lang: "en" | "ko"; key: string; combos: [string, string, string][]; rank?: number }[],
  { withRank = false }: { withRank?: boolean } = {},
): void {
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE dict_source (id INTEGER PRIMARY KEY, name TEXT, lang TEXT, url TEXT, license TEXT, version TEXT, fetched_at TEXT, note TEXT);
    CREATE TABLE word (id INTEGER PRIMARY KEY, lang TEXT, word_key TEXT, source_id INTEGER, UNIQUE (lang, word_key));
    CREATE TABLE word_combo (mode TEXT, front TEXT, back TEXT, word_id INTEGER, PRIMARY KEY (mode, front, back, word_id)) WITHOUT ROWID;
    INSERT INTO dict_source VALUES (1, '테스트', 'en', 'https://example.com', 'MIT', '1', '2026-11-23', '');
  `);
  if (withRank) db.exec("ALTER TABLE word ADD COLUMN freq_rank INTEGER");
  const insertWord = withRank
    ? db.prepare("INSERT INTO word (lang, word_key, source_id, freq_rank) VALUES (?, ?, 1, ?)")
    : db.prepare("INSERT INTO word (lang, word_key, source_id) VALUES (?, ?, 1)");
  const insertCombo = db.prepare("INSERT INTO word_combo VALUES (?, ?, ?, ?)");
  for (const row of rows) {
    const params: (string | number | null)[] = withRank ? [row.lang, row.key, row.rank ?? null] : [row.lang, row.key];
    const id = Number(insertWord.run(...params).lastInsertRowid);
    for (const [mode, front, back] of row.combos) insertCombo.run(mode, front, back, id);
  }
  db.close();
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "server-dict-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("SqliteDictionary", () => {
  it("표제어 존재 여부와 조합별 단어를 찾는다", () => {
    const path = join(dir, "dict.sqlite");
    makeDictionary(path, [
      { lang: "en", key: "BOOK", combos: [["EN", "B", "K"]] },
      { lang: "ko", key: "김밥", combos: [["KO_CONSONANT", "ㄱ", "ㅂ"], ["KO_VOWEL", "ㅣ", "ㅏ"]] },
    ]);
    const dictionary = new SqliteDictionary(path);
    try {
      expect(dictionary.has("EN", "BOOK")).toBe(true);
      expect(dictionary.has("EN", "김밥")).toBe(false);
      expect(dictionary.has("KO_VOWEL", "김밥")).toBe(true);
      expect(dictionary.wordsFor("EN", "B", "K")).toEqual(["BOOK"]);
      expect(dictionary.wordsFor("KO_VOWEL", "ㅣ", "ㅏ")).toEqual(["김밥"]);
      expect(dictionary.wordsFor("EN", "Z", "Q")).toEqual([]);
      expect(dictionary.wordCount("en")).toBe(1);
    } finally {
      dictionary.close();
    }
  });
});

describe("SqliteDictionary.wordsByFrequency", () => {
  const rows = [
    { lang: "en" as const, key: "BUSHWHACK", rank: 900, combos: [["EN", "B", "K"]] as [string, string, string][] },
    { lang: "en" as const, key: "BK", combos: [["EN", "B", "K"]] as [string, string, string][] },
    { lang: "en" as const, key: "BOCK", combos: [["EN", "B", "K"]] as [string, string, string][] },
    { lang: "en" as const, key: "BOOK", rank: 120, combos: [["EN", "B", "K"]] as [string, string, string][] },
    { lang: "en" as const, key: "BACK", rank: 40, combos: [["EN", "B", "K"]] as [string, string, string][] },
  ];

  it("빈도 순위가 있는 단어를 먼저, 나머지는 짧은 순·가나다순으로 돌려준다", () => {
    const path = join(dir, "ranked.sqlite");
    makeDictionary(path, rows, { withRank: true });
    const dictionary = new SqliteDictionary(path);
    try {
      expect(dictionary.wordsByFrequency("EN", "B", "K")).toEqual([
        { key: "BACK", rank: 40 },
        { key: "BOOK", rank: 120 },
        { key: "BUSHWHACK", rank: 900 },
        { key: "BK", rank: null },
        { key: "BOCK", rank: null },
      ]);
    } finally {
      dictionary.close();
    }
  });

  it("빈도 열이 없는 예전 사전 파일은 짧은 순·가나다순으로 돌려준다", () => {
    const path = join(dir, "legacy.sqlite");
    makeDictionary(path, rows);
    const dictionary = new SqliteDictionary(path);
    try {
      expect(dictionary.wordsByFrequency("EN", "B", "K").map((entry) => entry.key)).toEqual([
        "BK",
        "BACK",
        "BOCK",
        "BOOK",
        "BUSHWHACK",
      ]);
      expect(dictionary.wordsByFrequency("EN", "B", "K").every((entry) => entry.rank === null)).toBe(true);
    } finally {
      dictionary.close();
    }
  });
});

describe("loadDictionary", () => {
  it("개발 환경에서 파일이 없으면 임시 단어 목록으로 실행한다", () => {
    const dictionary = loadDictionary({ nodeEnv: "development", dictionaryPath: join(dir, "none.sqlite") }, log);
    expect(dictionary.has("EN", "BOOK")).toBe(true);
    expect(dictionary.has("KO_CONSONANT", "김밥")).toBe(true);
  });

  it("운영 환경에서 파일이 없으면 시작하지 않는다", () => {
    expect(() => loadDictionary({ nodeEnv: "production", dictionaryPath: join(dir, "none.sqlite") }, log)).toThrow(
      /사전 파일이 없습니다/,
    );
  });

  it("한국어가 비어 있으면 개발 환경에서는 한국어만 임시 목록을 쓴다", () => {
    const path = join(dir, "dict.sqlite");
    makeDictionary(path, [{ lang: "en", key: "QUIZZES", combos: [["EN", "Q", "S"]] }]);
    const dictionary = loadDictionary({ nodeEnv: "development", dictionaryPath: path }, log);
    expect(dictionary.has("EN", "QUIZZES")).toBe(true);
    expect(dictionary.has("EN", "BOOK")).toBe(false); // 영어는 임시 목록이 아니라 파일을 쓴다
    expect(dictionary.has("KO_CONSONANT", "김밥")).toBe(true); // 한국어는 임시 목록
  });

  it("운영 환경에서 한 언어라도 비어 있으면 시작하지 않는다", () => {
    const path = join(dir, "dict.sqlite");
    makeDictionary(path, [{ lang: "en", key: "BOOK", combos: [["EN", "B", "K"]] }]);
    expect(() => loadDictionary({ nodeEnv: "production", dictionaryPath: path }, log)).toThrow(/한국어/);
  });
});

describe("DICTIONARY_PATH 설정", () => {
  it("기본값은 실행 폴더 기준 data/dict.sqlite 의 절대 경로다", () => {
    const config = loadConfig({});
    expect(config.dictionaryPath).toBe(join(process.cwd(), "data/dict.sqlite"));
  });
});
