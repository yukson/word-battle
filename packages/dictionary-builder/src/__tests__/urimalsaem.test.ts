// packages/dictionary-builder/src/__tests__/urimalsaem.test.ts

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  cleanHeadword,
  isAcceptedEntry,
  isNounPos,
  listUrimalsaemFiles,
  readUrimalsaemFile,
  urimalsaemBatch,
} from "../sources/urimalsaem";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "urimalsaem-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const entry = (word: string, unit: string, type: string, pos?: string) => ({
  wordinfo: { word, word_unit: unit, word_type: "고유어" },
  senseinfo: pos === undefined ? { type, definition: "" } : { type, pos, definition: "" },
});

function writeSample(name: string, items: unknown[]): void {
  writeFileSync(
    join(dir, name),
    "﻿" + JSON.stringify({ channel: { total: items.length, item: items, lastBuildDate: "20261104013347" } }),
  );
}

describe("항목 거르기", () => {
  it("명사가 들어간 품사만 인정한다 (의존 명사·대명사 제외)", () => {
    expect(isNounPos("명사")).toBe(true);
    expect(isNounPos("관·명")).toBe(true);
    expect(isNounPos("명·부")).toBe(true);
    expect(isNounPos("의존 명사")).toBe(false);
    expect(isNounPos("대명사")).toBe(false);
    expect(isNounPos("동사")).toBe(false);
    expect(isNounPos(undefined)).toBe(false);
  });

  it("어휘 + 일반어 + 명사만 인정한다", () => {
    expect(isAcceptedEntry(entry("김밥", "어휘", "일반어", "명사"))).toBe(true);
    expect(isAcceptedEntry(entry("현암-동", "어휘", "일반어", "명사"))).toBe(true); // 지명(고유명사)
    expect(isAcceptedEntry(entry("현실^효과", "구", "일반어"))).toBe(false);
    expect(isAcceptedEntry(entry("혈마", "어휘", "방언", "명사"))).toBe(false);
    expect(isAcceptedEntry(entry("현지강의", "어휘", "북한어", "명사"))).toBe(false);
    expect(isAcceptedEntry(entry("혈-갈", "어휘", "옛말", "명사"))).toBe(false);
    expect(isAcceptedEntry(entry("먹다", "어휘", "일반어", "동사"))).toBe(false);
  });

  it("표제어의 '-'와 '^' 표시를 지운다", () => {
    expect(cleanHeadword("현실-화")).toBe("현실화");
    expect(cleanHeadword("현악^사중주")).toBe("현악사중주");
  });
});

describe("파일 읽기", () => {
  it("BOM 이 있는 JSON 을 읽어 인정 대상만 뽑는다", () => {
    writeSample("1621592_50000.json", [
      entry("김-밥", "어휘", "일반어", "명사"),
      entry("현암-동", "어휘", "일반어", "명사"),
      entry("먹다", "어휘", "일반어", "동사"),
      entry("현실^효과", "구", "일반어"),
      entry("혈마", "어휘", "방언", "명사"),
    ]);
    const result = readUrimalsaemFile(join(dir, "1621592_50000.json"));
    expect(result.words).toEqual(["김밥", "현암동"]);
    expect(result.total).toBe(5);
    expect(result.lastBuildDate).toBe("20261104013347");
  });

  it("형식이 다르면 파일 이름을 담은 오류를 낸다", () => {
    writeFileSync(join(dir, "broken.json"), "{not json");
    writeFileSync(join(dir, "other.json"), JSON.stringify({ hello: "world" }));
    expect(() => readUrimalsaemFile(join(dir, "broken.json"))).toThrow(/broken\.json.*JSON/);
    expect(() => readUrimalsaemFile(join(dir, "other.json"))).toThrow(/other\.json.*channel\.item/);
  });

  it("폴더의 .json 파일을 숫자 순서대로 읽는다", () => {
    writeSample("1621592_100000.json", [entry("나무", "어휘", "일반어", "명사")]);
    writeSample("1621592_50000.json", [entry("가방", "어휘", "일반어", "명사")]);
    writeFileSync(join(dir, "readme.txt"), "무시");
    expect(listUrimalsaemFiles(dir).map((f) => f.split(/[\\/]/).pop())).toEqual([
      "1621592_50000.json",
      "1621592_100000.json",
    ]);

    const seen: string[] = [];
    const batch = urimalsaemBatch(dir, (file) => seen.push(file));
    expect([...batch.words]).toEqual(["가방", "나무"]);
    expect(seen).toHaveLength(2);
    expect(batch.source.language).toBe("ko");
  });

  it(".json 파일이 없는 폴더는 안내와 함께 거부한다", () => {
    expect(() => listUrimalsaemFiles(dir)).toThrow(/\.json 파일이 없습니다/);
  });
});
