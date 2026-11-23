// packages/shared/src/domain/words.ts

import type { GameMode } from "./constants";
import { HANGUL_CHOSEONG, HANGUL_JUNGSEONG } from "./letters";

const SYLLABLE_START = 0xac00; // 가
const SYLLABLE_END = 0xd7a3; // 힣
const JUNGSEONG_COUNT = 21;
const JONGSEONG_COUNT = 28;

const ENGLISH_WORD = /^[A-Z]+$/;
const HANGUL_WORD = /^[가-힣]+$/;

export type WordNormalization =
  | { ok: true; key: string }
  | { ok: false; reason: "EMPTY" | "INVALID_CHARACTERS" };

/**
 * 제출한 단어를 비교용 키로 정규화한다 (기획서 §4.4).
 * - 앞뒤 공백 제거, 유니코드 NFC 정규화 (분리된 자모를 완성형으로 합친다)
 * - 영어는 대문자로 통일, 영문자만 허용
 * - 한글은 완성형 음절(가~힣)만 허용. 띄어쓰기·숫자·특수문자가 섞인 입력은 거부한다.
 */
export function normalizeWord(mode: GameMode, raw: string): WordNormalization {
  const value = raw.normalize("NFC").trim();
  if (value.length === 0) return { ok: false, reason: "EMPTY" };

  if (mode === "EN") {
    const upper = value.toUpperCase();
    return ENGLISH_WORD.test(upper) ? { ok: true, key: upper } : { ok: false, reason: "INVALID_CHARACTERS" };
  }
  return HANGUL_WORD.test(value) ? { ok: true, key: value } : { ok: false, reason: "INVALID_CHARACTERS" };
}

/** 완성형 한글 음절 하나를 초성·중성으로 분해한다. 한글 음절이 아니면 null. */
export function decomposeSyllable(syllable: string): { choseong: string; jungseong: string } | null {
  const codePoint = syllable.codePointAt(0);
  if (codePoint === undefined || codePoint < SYLLABLE_START || codePoint > SYLLABLE_END) return null;

  const offset = codePoint - SYLLABLE_START;
  const choseong = HANGUL_CHOSEONG[Math.floor(offset / (JUNGSEONG_COUNT * JONGSEONG_COUNT))];
  const jungseong = HANGUL_JUNGSEONG[Math.floor((offset % (JUNGSEONG_COUNT * JONGSEONG_COUNT)) / JONGSEONG_COUNT)];
  if (choseong === undefined || jungseong === undefined) return null;
  return { choseong, jungseong };
}

/**
 * 정규화된 단어의 앞 글자·뒤 글자를 모드 기준으로 구한다 (기획서 §2.1).
 * - 영어: 첫 알파벳 / 마지막 알파벳
 * - 한글 자음: 첫 음절의 초성 / 마지막 음절의 초성
 * - 한글 모음: 첫 음절의 중성 / 마지막 음절의 중성
 */
export function edgeLettersOf(mode: GameMode, key: string): { front: string; back: string } | null {
  const chars = Array.from(key);
  const first = chars[0];
  const last = chars[chars.length - 1];
  if (first === undefined || last === undefined) return null;

  if (mode === "EN") return { front: first, back: last };

  const head = decomposeSyllable(first);
  const tail = decomposeSyllable(last);
  if (!head || !tail) return null;
  return mode === "KO_CONSONANT"
    ? { front: head.choseong, back: tail.choseong }
    : { front: head.jungseong, back: tail.jungseong };
}

/** 단어의 글자 수 (영어는 알파벳 수, 한글은 음절 수) */
export function wordLength(key: string): number {
  return Array.from(key).length;
}

/** 정규화된 단어가 앞·뒤 글자 조건을 만족하는지 */
export function matchesLetters(mode: GameMode, key: string, front: string, back: string): boolean {
  const edges = edgeLettersOf(mode, key);
  return edges !== null && edges.front === front && edges.back === back;
}
