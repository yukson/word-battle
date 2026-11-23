// apps/server/src/domain/dictionary/Dictionary.ts

import type { GameMode } from "@word-battle/shared";

/** 사용 빈도 순위가 붙은 표제어. rank 는 1이 가장 자주 쓰이며, 빈도 목록에 없으면 null. */
export interface RankedWord {
  key: string;
  rank: number | null;
}

/**
 * 정답 판정용 사전. 3단계에서는 임시 단어 목록, 4단계에서 실제 사전 데이터(SQLite)로 교체한다.
 * 모든 단어는 shared 의 normalizeWord 로 만든 키로 다룬다.
 */
export interface Dictionary {
  /** 사전 표제어인지 */
  has(mode: GameMode, wordKey: string): boolean;
  /** 앞·뒤 글자 조건에 맞는 표제어 목록 (조합 인덱스, 기획서 §11.3) */
  wordsFor(mode: GameMode, front: string, back: string): readonly string[];
  /**
   * 앞·뒤 글자 조건에 맞는 표제어를 자주 쓰는 순서로 돌려준다 (무승부 예시용).
   * 빈도 정보가 있는 단어가 먼저(순위 오름차순), 없는 단어는 그 뒤에 짧은 순·가나다순으로 온다.
   */
  wordsByFrequency(mode: GameMode, front: string, back: string): readonly RankedWord[];
}
