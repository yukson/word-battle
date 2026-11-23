// apps/web/src/features/room/modes.ts

import type { GameMode } from "@word-battle/shared";

export interface ModeInfo {
  label: string;
  /** 앞 글자·뒤 글자가 가리키는 것 */
  rule: string;
  /** 기획서 §2.1 예시 */
  front: string;
  back: string;
  examples: string;
}

export const MODE_INFO: Record<GameMode, ModeInfo> = {
  EN: {
    label: "영어",
    rule: "첫 알파벳과 마지막 알파벳",
    front: "B",
    back: "K",
    examples: "BOOK, BANK, BACK",
  },
  KO_CONSONANT: {
    label: "한글 자음",
    rule: "첫 음절과 마지막 음절의 초성",
    front: "ㄱ",
    back: "ㅂ",
    examples: "김밥, 가방, 국밥",
  },
  KO_VOWEL: {
    label: "한글 모음",
    rule: "첫 음절과 마지막 음절의 모음",
    front: "ㅏ",
    back: "ㅜ",
    examples: "나무, 가구, 상추",
  },
};
