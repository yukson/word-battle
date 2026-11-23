// apps/server/src/__tests__/wordRules.test.ts

import { describe, expect, it } from "vitest";
import {
  HANGUL_CHOSEONG,
  HANGUL_JUNGSEONG,
  decomposeSyllable,
  edgeLettersOf,
  lettersFor,
  matchesLetters,
  normalizeLetter,
  normalizeWord,
} from "@word-battle/shared";
import { InMemoryDictionary } from "../infra/dictionary/InMemoryDictionary";

describe("글자 집합", () => {
  it("모드별 글자 수: 알파벳 26, 초성 19, 중성 21 (기획서 §2.1)", () => {
    expect(lettersFor("EN")).toHaveLength(26);
    expect(lettersFor("KO_CONSONANT")).toHaveLength(19);
    expect(lettersFor("KO_VOWEL")).toHaveLength(21);
    expect(HANGUL_CHOSEONG.join("")).toBe("ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ");
    expect(HANGUL_JUNGSEONG.join("")).toBe("ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ");
  });
});

describe("normalizeLetter", () => {
  it("영어는 대문자로 통일하고 공백을 지운다", () => {
    expect(normalizeLetter("EN", " b ")).toBe("B");
  });

  it("다른 모드의 글자·여러 글자·빈 값은 거부한다", () => {
    expect(normalizeLetter("EN", "ㄱ")).toBeNull();
    expect(normalizeLetter("EN", "AB")).toBeNull();
    expect(normalizeLetter("EN", "")).toBeNull();
    expect(normalizeLetter("KO_CONSONANT", "ㅏ")).toBeNull();
    expect(normalizeLetter("KO_CONSONANT", "가")).toBeNull();
    expect(normalizeLetter("KO_VOWEL", "ㄱ")).toBeNull();
  });

  it("겹받침용 자음(ㄳ 등)은 초성이 아니므로 거부한다", () => {
    expect(normalizeLetter("KO_CONSONANT", "ㄳ")).toBeNull();
  });

  it("조합형 자모(U+1100, U+1161)는 호환 자모로 바꿔 받는다", () => {
    expect(normalizeLetter("KO_CONSONANT", "ᄀ")).toBe("ㄱ");
    expect(normalizeLetter("KO_CONSONANT", "ᄒ")).toBe("ㅎ");
    expect(normalizeLetter("KO_VOWEL", "ᅡ")).toBe("ㅏ");
    expect(normalizeLetter("KO_VOWEL", "ᅵ")).toBe("ㅣ");
  });
});

describe("normalizeWord", () => {
  it("영어는 대소문자 구분 없이 대문자 키로 만든다", () => {
    expect(normalizeWord("EN", "  Book ")).toEqual({ ok: true, key: "BOOK" });
  });

  it("빈 값과 허용하지 않는 문자를 구분한다", () => {
    expect(normalizeWord("EN", "   ")).toEqual({ ok: false, reason: "EMPTY" });
    expect(normalizeWord("EN", "BO OK")).toEqual({ ok: false, reason: "INVALID_CHARACTERS" });
    expect(normalizeWord("EN", "B00K")).toEqual({ ok: false, reason: "INVALID_CHARACTERS" });
    expect(normalizeWord("EN", "café")).toEqual({ ok: false, reason: "INVALID_CHARACTERS" });
    expect(normalizeWord("KO_CONSONANT", "김 밥")).toEqual({ ok: false, reason: "INVALID_CHARACTERS" });
    expect(normalizeWord("KO_CONSONANT", "김밥!")).toEqual({ ok: false, reason: "INVALID_CHARACTERS" });
    expect(normalizeWord("KO_CONSONANT", "ㄱㅂ")).toEqual({ ok: false, reason: "INVALID_CHARACTERS" });
  });

  it("분리된 자모(NFD)로 들어온 한글은 완성형으로 합친다", () => {
    expect(normalizeWord("KO_VOWEL", "나무".normalize("NFD"))).toEqual({ ok: true, key: "나무" });
  });
});

describe("초성·중성 분해와 앞뒤 글자", () => {
  it("완성형 음절을 초성·중성으로 나눈다", () => {
    expect(decomposeSyllable("김")).toEqual({ choseong: "ㄱ", jungseong: "ㅣ" });
    expect(decomposeSyllable("힣")).toEqual({ choseong: "ㅎ", jungseong: "ㅣ" });
    expect(decomposeSyllable("가")).toEqual({ choseong: "ㄱ", jungseong: "ㅏ" });
    expect(decomposeSyllable("뷁")).toEqual({ choseong: "ㅂ", jungseong: "ㅞ" });
    expect(decomposeSyllable("A")).toBeNull();
  });

  it("기획서 예시대로 앞·뒤 글자를 구한다", () => {
    expect(edgeLettersOf("EN", "BOOK")).toEqual({ front: "B", back: "K" });
    expect(edgeLettersOf("KO_CONSONANT", "김밥")).toEqual({ front: "ㄱ", back: "ㅂ" });
    expect(edgeLettersOf("KO_CONSONANT", "국밥")).toEqual({ front: "ㄱ", back: "ㅂ" });
    expect(edgeLettersOf("KO_VOWEL", "나무")).toEqual({ front: "ㅏ", back: "ㅜ" });
    expect(edgeLettersOf("KO_VOWEL", "상추")).toEqual({ front: "ㅏ", back: "ㅜ" });
  });

  it("앞 글자만 맞거나 뒤 글자만 맞으면 불일치", () => {
    expect(matchesLetters("EN", "BOOK", "B", "K")).toBe(true);
    expect(matchesLetters("EN", "BOAT", "B", "K")).toBe(false);
    expect(matchesLetters("EN", "DESK", "B", "K")).toBe(false);
    expect(matchesLetters("KO_CONSONANT", "가방", "ㄱ", "ㅂ")).toBe(true);
    expect(matchesLetters("KO_CONSONANT", "가구", "ㄱ", "ㅂ")).toBe(false);
  });
});

describe("InMemoryDictionary", () => {
  const dictionary = new InMemoryDictionary({
    en: ["book", "BANK", "Back", "bad word", "B00K"],
    ko: ["김밥", "가방", "나무", "띄어 쓰기"],
  });

  it("형식이 맞지 않는 단어는 건너뛰고 나머지는 정규화해서 담는다", () => {
    expect(dictionary.size("EN")).toBe(3);
    expect(dictionary.size("KO_CONSONANT")).toBe(3);
    expect(dictionary.has("EN", "BOOK")).toBe(true);
    expect(dictionary.has("EN", "book")).toBe(false);
  });

  it("조합 인덱스로 앞·뒤 글자에 맞는 단어를 찾는다", () => {
    expect([...dictionary.wordsFor("EN", "B", "K")].sort()).toEqual(["BACK", "BANK", "BOOK"]);
    expect([...dictionary.wordsFor("KO_CONSONANT", "ㄱ", "ㅂ")].sort()).toEqual(["가방", "김밥"]);
    expect(dictionary.wordsFor("KO_VOWEL", "ㅏ", "ㅜ")).toEqual(["나무"]);
    expect(dictionary.wordsFor("EN", "Z", "Q")).toEqual([]);
  });
});
