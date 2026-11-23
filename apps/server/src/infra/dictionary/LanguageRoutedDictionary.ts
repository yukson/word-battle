// apps/server/src/infra/dictionary/LanguageRoutedDictionary.ts

import type { GameMode } from "@word-battle/shared";
import type { Dictionary, RankedWord } from "../../domain/dictionary/Dictionary";
import { LANGUAGE_OF_MODE, type DictionaryLanguage } from "./SqliteDictionary";

/** 언어마다 다른 사전을 쓰도록 나눠 준다 (예: 영어는 실제 사전, 한국어는 아직 임시 목록). */
export class LanguageRoutedDictionary implements Dictionary {
  private readonly byLanguage: Record<DictionaryLanguage, Dictionary>;

  constructor(byLanguage: Record<DictionaryLanguage, Dictionary>) {
    this.byLanguage = byLanguage;
  }

  has(mode: GameMode, wordKey: string): boolean {
    return this.byLanguage[LANGUAGE_OF_MODE[mode]].has(mode, wordKey);
  }

  wordsFor(mode: GameMode, front: string, back: string): readonly string[] {
    return this.byLanguage[LANGUAGE_OF_MODE[mode]].wordsFor(mode, front, back);
  }

  wordsByFrequency(mode: GameMode, front: string, back: string): readonly RankedWord[] {
    return this.byLanguage[LANGUAGE_OF_MODE[mode]].wordsByFrequency(mode, front, back);
  }
}
