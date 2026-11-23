// apps/server/src/infra/dictionary/InMemoryDictionary.ts

import { MIN_WORD_LENGTH, edgeLettersOf, normalizeWord, wordLength, type GameMode } from "@word-battle/shared";
import type { Dictionary } from "../../domain/dictionary/Dictionary";

export interface WordSource {
  /** 영어 단어 */
  en: readonly string[];
  /** 한글 단어 (자음 모드와 모음 모드가 함께 쓴다) */
  ko: readonly string[];
}

type Language = "en" | "ko";

const LANGUAGE_OF: Record<GameMode, Language> = {
  EN: "en",
  KO_CONSONANT: "ko",
  KO_VOWEL: "ko",
};

const EMPTY: readonly string[] = [];

/** 메모리에 단어 목록과 조합 인덱스를 들고 있는 사전. 형식이 맞지 않거나 한 글자인 단어는 건너뛴다. */
export class InMemoryDictionary implements Dictionary {
  private readonly words: Record<Language, Set<string>> = { en: new Set(), ko: new Set() };
  private readonly combos = new Map<string, string[]>();

  constructor(source: WordSource) {
    this.load("EN", source.en);
    this.load("KO_CONSONANT", source.ko);
    this.load("KO_VOWEL", source.ko);
  }

  has(mode: GameMode, wordKey: string): boolean {
    return this.words[LANGUAGE_OF[mode]].has(wordKey);
  }

  wordsFor(mode: GameMode, front: string, back: string): readonly string[] {
    return this.combos.get(comboKey(mode, front, back)) ?? EMPTY;
  }

  /** 모드별 표제어 수 (로그·테스트 확인용) */
  size(mode: GameMode): number {
    return this.words[LANGUAGE_OF[mode]].size;
  }

  private load(mode: GameMode, raw: readonly string[]): void {
    const words = this.words[LANGUAGE_OF[mode]];
    for (const entry of raw) {
      const normalized = normalizeWord(mode, entry);
      if (!normalized.ok || wordLength(normalized.key) < MIN_WORD_LENGTH) continue;
      const edges = edgeLettersOf(mode, normalized.key);
      if (!edges) continue;

      const key = comboKey(mode, edges.front, edges.back);
      const list = this.combos.get(key) ?? [];
      if (!list.includes(normalized.key)) list.push(normalized.key);
      this.combos.set(key, list);
      words.add(normalized.key);
    }
  }
}

function comboKey(mode: GameMode, front: string, back: string): string {
  return `${mode}|${front}|${back}`;
}
