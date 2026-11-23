// apps/web/src/features/game/labels.ts

import type { GameMode, PlayerRole } from "@word-battle/shared";

export const ROLE_LABEL: Record<PlayerRole, string> = {
  FRONT: "앞 글자",
  BACK: "뒤 글자",
};

/** 앞 글자·뒤 글자가 단어의 어디를 정하는지 */
const EDGE_NAME: Record<GameMode, Record<PlayerRole, string>> = {
  EN: { FRONT: "첫 알파벳", BACK: "마지막 알파벳" },
  KO_CONSONANT: { FRONT: "첫 음절의 초성", BACK: "마지막 음절의 초성" },
  KO_VOWEL: { FRONT: "첫 음절의 모음", BACK: "마지막 음절의 모음" },
};

/** 모드별 글자 이름 ("알파벳", "자음", "모음") */
export const LETTER_KIND: Record<GameMode, string> = {
  EN: "알파벳",
  KO_CONSONANT: "자음",
  KO_VOWEL: "모음",
};

export function roleDescription(mode: GameMode, role: PlayerRole): string {
  return `단어의 ${EDGE_NAME[mode][role]}을 정해요.`;
}

export function wordRule(mode: GameMode, front: string, back: string): string {
  const edges = EDGE_NAME[mode];
  const language = mode === "EN" ? "영어 단어" : "단어";
  return `${edges.FRONT}이 ${front}, ${edges.BACK}이 ${back}인 ${language}를 입력하세요.`;
}

export function seconds(ms: number): number {
  return Math.ceil(ms / 1000);
}
