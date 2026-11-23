// packages/shared/src/domain/letters.ts

import type { GameMode } from "./constants";

/** 영어 모드 글자: A~Z */
export const ENGLISH_LETTERS: readonly string[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

/** 현대 한글 초성 19자 (기획서 §2.1, 유니코드 초성 순서와 같다) */
export const HANGUL_CHOSEONG: readonly string[] = [
  "ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ",
  "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ",
];

/** 현대 한글 중성 21자 (기획서 §2.1, 유니코드 중성 순서와 같다) */
export const HANGUL_JUNGSEONG: readonly string[] = [
  "ㅏ", "ㅐ", "ㅑ", "ㅒ", "ㅓ", "ㅔ", "ㅕ", "ㅖ", "ㅗ", "ㅘ", "ㅙ",
  "ㅚ", "ㅛ", "ㅜ", "ㅝ", "ㅞ", "ㅟ", "ㅠ", "ㅡ", "ㅢ", "ㅣ",
];

/** 모드별로 고를 수 있는 글자 집합 */
export function lettersFor(mode: GameMode): readonly string[] {
  switch (mode) {
    case "EN":
      return ENGLISH_LETTERS;
    case "KO_CONSONANT":
      return HANGUL_CHOSEONG;
    case "KO_VOWEL":
      return HANGUL_JUNGSEONG;
  }
}

/** 조합형 자모(U+1100~, U+1161~)로 들어온 입력을 호환 자모(ㄱ, ㅏ)로 바꾸기 위한 시작 위치 */
const CONJOINING_CHOSEONG_START = 0x1100;
const CONJOINING_JUNGSEONG_START = 0x1161;

/**
 * 사용자가 고른 글자를 정규화하고 모드에 맞는지 확인한다.
 * - 앞뒤 공백 제거, 영어는 대문자로 통일
 * - 조합형 자모는 호환 자모로 변환
 * 허용되지 않는 값(빈 값, 여러 글자, 다른 모드의 글자)이면 null.
 */
export function normalizeLetter(mode: GameMode, raw: string): string | null {
  const chars = Array.from(raw.trim().normalize("NFC"));
  if (chars.length !== 1) return null;

  let letter = chars[0] as string;
  const codePoint = letter.codePointAt(0) ?? 0;

  if (mode === "EN") {
    letter = letter.toUpperCase();
  } else if (mode === "KO_CONSONANT") {
    const index = codePoint - CONJOINING_CHOSEONG_START;
    if (index >= 0 && index < HANGUL_CHOSEONG.length) letter = HANGUL_CHOSEONG[index] as string;
  } else {
    const index = codePoint - CONJOINING_JUNGSEONG_START;
    if (index >= 0 && index < HANGUL_JUNGSEONG.length) letter = HANGUL_JUNGSEONG[index] as string;
  }

  return lettersFor(mode).includes(letter) ? letter : null;
}
