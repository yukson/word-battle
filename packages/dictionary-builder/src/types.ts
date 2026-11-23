// packages/dictionary-builder/src/types.ts

export type Language = "en" | "ko";

/** 사전 데이터 출처 (기획서 §11.1: 출처·라이선스·갱신 시점을 기록한다) */
export interface SourceInfo {
  name: string;
  language: Language;
  url: string;
  license: string;
  /** 데이터 버전 또는 내려받은 파일 이름 */
  version: string;
  /** 사용한 거른 규칙 등 설명 */
  note: string;
}

/** 한 출처에서 뽑아낸 표제어 목록 */
export interface WordBatch {
  source: SourceInfo;
  words: Iterable<string>;
}

export interface BuildStats {
  language: Language;
  source: string;
  read: number;
  inserted: number;
  skippedInvalid: number;
  skippedTooShort: number;
  duplicates: number;
}
