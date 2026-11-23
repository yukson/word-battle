// packages/dictionary-builder/src/__tests__/frequency.test.ts

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyFrequencyRanks, parseFrequencyList } from "../frequency";
import type { SourceInfo } from "../types";
import { writeDictionary } from "../writeDictionary";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "freq-test-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const source = (language: "en" | "ko"): SourceInfo => ({
  name: `테스트 ${language}`,
  language,
  url: "https://example.com",
  license: "MIT",
  version: "1",
  note: "",
});

function ranksOf(path: string): Record<string, number | null> {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const result: Record<string, number | null> = {};
    for (const row of db.prepare("SELECT word_key, freq_rank FROM word ORDER BY word_key").all()) {
      result[String(row.word_key)] = row.freq_rank === null ? null : Number(row.freq_rank);
    }
    return result;
  } finally {
    db.close();
  }
}

describe("parseFrequencyList", () => {
  it("줄 순서대로 순위를 매기고, 정규화한 뒤 처음 나온 순위만 남긴다", () => {
    const ranks = parseFrequencyList("you 100\nBook 90\nbook 80\n\nit's 70\nback 60\r\n", "en");
    expect([...ranks]).toEqual([
      ["YOU", 1],
      ["BOOK", 2],
      ["BACK", 5],
    ]);
  });

  it("한국어는 NFC 로 맞추고 한글이 아닌 줄은 건너뛴다", () => {
    const decomposed = "가방".normalize("NFD");
    const ranks = parseFrequencyList(`ok 10\n${decomposed} 9\n김밥 8`, "ko");
    expect([...ranks]).toEqual([
      ["가방", 2],
      ["김밥", 3],
    ]);
  });
});

describe("applyFrequencyRanks", () => {
  it("사전 단어에 순위를 채우고, 목록에 없는 단어는 NULL 로 둔다", () => {
    const path = join(dir, "dict.sqlite");
    writeDictionary(path, [{ source: source("en"), words: ["book", "back", "bk"] }], new Date());

    const stats = applyFrequencyRanks(path, { en: new Map([["BACK", 3], ["BOOK", 7], ["ZEBRA", 9]]) }, "test");
    expect(stats).toEqual([{ language: "en", listed: 3, matched: 2 }]);
    expect(ranksOf(path)).toEqual({ BACK: 3, BK: null, BOOK: 7 });
  });

  it("빈도 열이 없는 예전 사전 파일에도 열을 추가해 적용하고, 다시 실행하면 새 순위로 바꾼다", () => {
    const path = join(dir, "legacy.sqlite");
    const db = new DatabaseSync(path);
    db.exec(`
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE word (id INTEGER PRIMARY KEY, lang TEXT, word_key TEXT, source_id INTEGER, UNIQUE (lang, word_key));
      INSERT INTO word (lang, word_key, source_id) VALUES ('ko', '가방', 1), ('ko', '김밥', 1);
    `);
    db.close();

    applyFrequencyRanks(path, { ko: new Map([["가방", 1], ["김밥", 2]]) }, "v1");
    expect(ranksOf(path)).toEqual({ 가방: 1, 김밥: 2 });

    applyFrequencyRanks(path, { ko: new Map([["김밥", 5]]) }, "v2");
    expect(ranksOf(path)).toEqual({ 가방: null, 김밥: 5 });

    const check = new DatabaseSync(path, { readOnly: true });
    const meta = Object.fromEntries(check.prepare("SELECT key, value FROM meta").all().map((r) => [r.key, r.value]));
    check.close();
    expect(meta).toMatchObject({ schema_version: "2", frequency_version: "v2" });
  });

  it("word 테이블이 없는 파일이면 오류를 낸다", () => {
    const path = join(dir, "empty.sqlite");
    new DatabaseSync(path).close();
    expect(() => applyFrequencyRanks(path, {}, "v1")).toThrow(/word 테이블/);
  });
});
