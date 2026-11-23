// packages/dictionary-builder/src/sources/urimalsaem.ts

import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { SourceInfo, WordBatch } from "../types";

export const URIMALSAEM_SOURCE: Omit<SourceInfo, "version"> = {
  name: "국립국어원 우리말샘",
  language: "ko",
  url: "https://opendict.korean.go.kr/",
  license: "CC BY-SA 2.0 KR (https://creativecommons.org/licenses/by-sa/2.0/kr/)",
  note:
    "전체 내려받기(JSON)에서 단위 '어휘', 구분 '일반어', 품사에 명사가 포함된 표제어만 사용 (고유명사 포함). " +
    "구·속담·관용구, 옛말·북한어·방언, 옛한글·괄호가 든 표제어는 제외. 표제어의 '-', '^' 표시는 지운다.",
};

/** 우리말샘 JSON 항목 중 이 빌더가 읽는 부분 */
export interface UrimalsaemItem {
  wordinfo?: { word?: unknown; word_unit?: unknown };
  senseinfo?: { type?: unknown; pos?: unknown };
}

interface UrimalsaemFile {
  channel?: { item?: unknown; lastBuildDate?: unknown };
}

/** 품사에 명사가 들어 있는지 ("명사", "관·명", "명·부"). 의존 명사·대명사는 제외한다. */
export function isNounPos(pos: unknown): boolean {
  if (typeof pos !== "string") return false;
  return pos.split("·").some((part) => {
    const trimmed = part.trim();
    return trimmed === "명사" || trimmed === "명";
  });
}

/** 게임 정답으로 인정할 항목인지: 단위 '어휘' + 구분 '일반어' + 명사 */
export function isAcceptedEntry(item: UrimalsaemItem): boolean {
  return (
    item.wordinfo?.word_unit === "어휘" &&
    item.senseinfo?.type === "일반어" &&
    isNounPos(item.senseinfo?.pos)
  );
}

/** 표제어의 형태소 경계(-)와 띄어쓰기 허용(^) 표시를 지운다. 예: "현실-화" → "현실화" */
export function cleanHeadword(word: string): string {
  return word.replace(/[-^]/g, "");
}

export interface UrimalsaemFileResult {
  words: string[];
  total: number;
  lastBuildDate: string | null;
}

/** 우리말샘 JSON 파일 하나를 읽어 인정 대상 표제어를 뽑는다. 형식이 다르면 파일 이름을 담은 오류를 던진다. */
export function readUrimalsaemFile(path: string): UrimalsaemFileResult {
  const text = readFileSync(path, "utf8").replace(/^﻿/, "");
  let parsed: UrimalsaemFile;
  try {
    parsed = JSON.parse(text) as UrimalsaemFile;
  } catch (err) {
    throw new Error(`${basename(path)}: JSON 형식이 아닙니다 (${err instanceof Error ? err.message : String(err)})`);
  }

  const items = parsed.channel?.item;
  if (!Array.isArray(items)) {
    throw new Error(`${basename(path)}: 우리말샘 형식이 아닙니다 (channel.item 목록이 없음)`);
  }

  const words: string[] = [];
  for (const item of items as UrimalsaemItem[]) {
    const word = item?.wordinfo?.word;
    if (typeof word === "string" && isAcceptedEntry(item)) {
      words.push(cleanHeadword(word));
    }
  }

  const lastBuildDate = parsed.channel?.lastBuildDate;
  return {
    words,
    total: items.length,
    lastBuildDate: typeof lastBuildDate === "string" || typeof lastBuildDate === "number" ? String(lastBuildDate) : null,
  };
}

/** 폴더 안의 .json 파일 목록 (이름순) */
export function listUrimalsaemFiles(dir: string): string[] {
  const files = readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith(".json"))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .map((name) => join(dir, name));
  if (files.length === 0) {
    throw new Error(`${dir}: .json 파일이 없습니다. 우리말샘 '전체 내려받기'(JSON) 압축을 푼 폴더를 지정해 주세요.`);
  }
  return files;
}

/**
 * 폴더의 우리말샘 JSON 파일을 하나씩 읽으며 표제어를 내보낸다.
 * 파일이 크므로(개당 약 75MB) 한 번에 한 파일만 메모리에 올린다.
 */
export function urimalsaemBatch(
  dir: string,
  onFile: (file: string, result: UrimalsaemFileResult) => void = () => undefined,
): WordBatch {
  const files = listUrimalsaemFiles(dir);
  const source: SourceInfo = { ...URIMALSAEM_SOURCE, version: basename(dir) };

  function* words(): Generator<string> {
    for (const file of files) {
      const result = readUrimalsaemFile(file);
      onFile(file, result);
      yield* result.words;
    }
  }

  return { source, words: words() };
}
