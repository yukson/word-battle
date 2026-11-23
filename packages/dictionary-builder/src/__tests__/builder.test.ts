// packages/dictionary-builder/src/__tests__/builder.test.ts

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pluralsOf, readWordNetNouns, wordNetBatch } from "../sources/wordnet";
import type { SourceInfo } from "../types";
import { writeDictionary } from "../writeDictionary";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "dict-test-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const SAMPLE_DATA_NOUN = [
  "  1 This software and database is being provided to you",
  "00000001 03 n 02 book 0 volume 0 000 | a written work",
  "00000002 15 n 01 Paris 0 000 | capital of France",
  "00000003 15 n 02 bath 0 Bath 0 000 | a vessel; a city",
  "00000004 15 n 01 DNA 0 000 | an acid",
  "00000005 06 n 02 ice_cream 0 x-ray 0 000 | compound",
  "00000006 06 n 0a a 0 b 0 c 0 d 0 e 0 f 0 g 0 h 0 i 0 child 0 000 | hex word count",
  "00000007 06 n 01 .22 0 000 | a calibre",
  "00000008 06 n 01 sheep 0 000 | an animal",
].join("\n");

describe("readWordNetNouns", () => {
  it("일반 명사와 고유명사·약어를 나누고, 복합어·숫자는 뺀다", () => {
    writeFileSync(join(dir, "data.noun"), SAMPLE_DATA_NOUN);
    const { common, proper } = readWordNetNouns(dir);

    expect(common).toEqual(expect.arrayContaining(["book", "volume", "bath", "child", "sheep"]));
    expect(proper).toEqual(["DNA", "Paris"]);
    // bath 는 소문자로도 쓰였으므로 고유명사로 따로 세지 않는다.
    expect(proper).not.toContain("Bath");
    for (const excluded of ["ice_cream", "x-ray", ".22"]) {
      expect([...common, ...proper]).not.toContain(excluded);
    }
  });
});

describe("pluralsOf", () => {
  it("규칙·불규칙 복수형을 만들고, 단수와 같은 형태는 만들지 않는다", () => {
    expect(pluralsOf(["book", "box", "city", "child", "mouse", "knife", "sheep"])).toEqual([
      "books", "boxes", "children", "cities", "knives", "mice",
    ]);
  });
});

describe("wordNetBatch", () => {
  it("일반 명사·고유명사·약어·복수형을 모두 담는다", () => {
    writeFileSync(join(dir, "data.noun"), SAMPLE_DATA_NOUN);
    const words = [...wordNetBatch(dir, "test").words];
    expect(words).toEqual(expect.arrayContaining(["book", "books", "Paris", "DNA", "children", "sheep"]));
    expect(words).not.toContain("Parises");
    expect(words).not.toContain("DNAs");
  });
});

describe("writeDictionary", () => {
  const source = (language: "en" | "ko"): SourceInfo => ({
    name: language === "en" ? "테스트 영어" : "테스트 한국어",
    language,
    url: "https://example.com",
    license: "테스트",
    version: "1",
    note: "",
  });

  it("정규화·중복 제거·한 글자 제외 후 표제어와 조합 인덱스를 저장한다", () => {
    const out = join(dir, "dict.sqlite");
    const stats = writeDictionary(
      out,
      [
        { source: source("en"), words: ["book", "BOOK", "bank", "a", "ice cream", "cat"] },
        { source: source("ko"), words: ["김밥", "가방", "강", "띄어 쓰기", "나무"] },
      ],
      new Date("2026-11-23T00:00:00Z"),
    );

    expect(stats[0]).toMatchObject({ read: 6, inserted: 3, duplicates: 1, skippedTooShort: 1, skippedInvalid: 1 });
    expect(stats[1]).toMatchObject({ read: 5, inserted: 3, skippedTooShort: 1, skippedInvalid: 1 });

    const db = new DatabaseSync(out, { readOnly: true });
    try {
      const combo = (mode: string, front: string, back: string): string[] =>
        (
          db
            .prepare(
              "SELECT w.word_key FROM word_combo c JOIN word w ON w.id = c.word_id WHERE mode = ? AND front = ? AND back = ? ORDER BY 1",
            )
            .all(mode, front, back) as { word_key: string }[]
        ).map((row) => row.word_key);

      expect(combo("EN", "B", "K")).toEqual(["BANK", "BOOK"]);
      expect(combo("KO_CONSONANT", "ㄱ", "ㅂ")).toEqual(["가방", "김밥"]);
      expect(combo("KO_VOWEL", "ㅏ", "ㅜ")).toEqual(["나무"]);

      const sources = db
        .prepare("SELECT name, lang, fetched_at FROM dict_source ORDER BY id")
        .all()
        .map((row) => ({ ...row }));
      expect(sources).toEqual([
        { name: "테스트 영어", lang: "en", fetched_at: "2026-11-23T00:00:00.000Z" },
        { name: "테스트 한국어", lang: "ko", fetched_at: "2026-11-23T00:00:00.000Z" },
      ]);
      expect({ ...db.prepare("SELECT value FROM meta WHERE key = 'min_word_length'").get() }).toEqual({ value: "2" });
    } finally {
      db.close();
    }
  });
});
