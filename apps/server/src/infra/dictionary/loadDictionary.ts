// apps/server/src/infra/dictionary/loadDictionary.ts

import { existsSync } from "node:fs";
import type { AppConfig } from "../../config/env";
import type { Dictionary } from "../../domain/dictionary/Dictionary";
import type { Logger } from "../logger";
import { InMemoryDictionary } from "./InMemoryDictionary";
import { LanguageRoutedDictionary } from "./LanguageRoutedDictionary";
import { SqliteDictionary, type DictionaryLanguage } from "./SqliteDictionary";
import { TEMP_WORDS } from "./tempWords";

const LANGUAGE_NAME: Record<DictionaryLanguage, string> = { en: "영어", ko: "한국어" };

/**
 * 사전 파일(SQLite)을 연다.
 * - 운영(production): 파일이 없거나 한 언어라도 비어 있으면 시작하지 않는다.
 * - 개발·테스트: 비어 있는 언어는 임시 단어 목록으로 대신하고 경고를 남긴다.
 */
export function loadDictionary(config: Pick<AppConfig, "nodeEnv" | "dictionaryPath">, log: Logger): Dictionary {
  const strict = config.nodeEnv === "production";
  const temp = new InMemoryDictionary(TEMP_WORDS);

  if (!existsSync(config.dictionaryPath)) {
    const message = `사전 파일이 없습니다: ${config.dictionaryPath} (npm run build:dict 로 만들 수 있어요)`;
    if (strict) throw new Error(message);
    log.warn(`${message} — 임시 단어 목록으로 실행합니다.`);
    return temp;
  }

  const sqlite = new SqliteDictionary(config.dictionaryPath);
  const chosen: Record<DictionaryLanguage, Dictionary> = { en: sqlite, ko: sqlite };

  for (const language of ["en", "ko"] as const) {
    const count = sqlite.wordCount(language);
    if (count > 0) {
      log.info({ language, words: count }, `${LANGUAGE_NAME[language]} 사전을 불러왔습니다.`);
      continue;
    }
    const message = `사전 파일에 ${LANGUAGE_NAME[language]} 단어가 없습니다.`;
    if (strict) throw new Error(message);
    log.warn(`${message} — ${LANGUAGE_NAME[language]}는 임시 단어 목록으로 실행합니다.`);
    chosen[language] = temp;
  }

  for (const source of sqlite.sources()) {
    log.info({ source: source.name, version: source.version, license: source.license }, "사전 출처");
  }

  return new LanguageRoutedDictionary(chosen);
}
