// packages/dictionary-builder/src/sources/wordnet.ts

import { readFileSync } from "node:fs";
import { join } from "node:path";
import pluralize from "pluralize";
import type { SourceInfo, WordBatch } from "../types";

/** 알파벳으로만 된 표제어 (복합어 밑줄·하이픈·숫자·아포스트로피·점 제외) */
const ALPHABETIC = /^[A-Za-z]+$/;
const LOWERCASE = /^[a-z]+$/;

export const WORDNET_SOURCE: Omit<SourceInfo, "version"> = {
  name: "Princeton WordNet",
  language: "en",
  url: "https://wordnet.princeton.edu/",
  license: "WordNet License (https://wordnet.princeton.edu/license-and-commercial-use)",
  note:
    "명사(data.noun)의 알파벳 표제어 전체(일반 명사·고유명사·약어). " +
    "일반 명사는 복수형도 인정하며 복수형은 pluralize(MIT) 규칙으로 만든다. 복합어·숫자는 제외.",
};

export interface WordNetNouns {
  /** 소문자로 한 번 이상 쓰인 일반 명사 (book, bath) */
  common: string[];
  /** 대문자로만 쓰인 고유명사·약어 (Paris, DNA) */
  proper: string[];
}

/**
 * WordNet 명사 데이터에서 알파벳 표제어를 뽑아 일반 명사와 고유명사·약어로 나눈다.
 *
 * data.noun 한 줄 형식: `offset lex_filenum ss_type w_cnt(16진수) word lex_id [word lex_id ...] ...`
 * WordNet 은 고유명사·약어를 대문자로 적는다. 같은 철자가 소문자로 한 번이라도 쓰였으면 일반 명사로 본다.
 */
export function readWordNetNouns(dictDir: string): WordNetNouns {
  const text = readFileSync(join(dictDir, "data.noun"), "utf8");
  const common = new Set<string>();
  const capitalized = new Map<string, string>();

  for (const line of text.split("\n")) {
    // 파일 앞부분의 라이선스 안내 줄은 공백 두 칸으로 시작한다.
    if (line.length === 0 || line.startsWith("  ")) continue;

    const tokens = line.split(" ");
    const wordCount = Number.parseInt(tokens[3] ?? "", 16);
    if (!Number.isFinite(wordCount)) continue;

    for (let i = 0; i < wordCount; i += 1) {
      const word = tokens[4 + i * 2];
      if (!word || !ALPHABETIC.test(word)) continue;
      if (LOWERCASE.test(word)) {
        common.add(word);
      } else {
        capitalized.set(word.toLowerCase(), word);
      }
    }
  }

  const proper = [...capitalized.entries()]
    .filter(([lower]) => !common.has(lower))
    .map(([, original]) => original);

  return { common: [...common].sort(), proper: proper.sort() };
}

/** 일반 명사의 복수형. 단수와 같으면(sheep, rice) 만들지 않는다. */
export function pluralsOf(nouns: Iterable<string>): string[] {
  const plurals = new Set<string>();
  for (const noun of nouns) {
    const plural = pluralize.plural(noun);
    if (plural !== noun && LOWERCASE.test(plural)) plurals.add(plural);
  }
  return [...plurals].sort();
}

export function wordNetBatch(dictDir: string, version: string): WordBatch {
  const { common, proper } = readWordNetNouns(dictDir);
  return {
    source: { ...WORDNET_SOURCE, version },
    words: [...common, ...proper, ...pluralsOf(common)],
  };
}
