// apps/web/src/features/room/difficulties.ts

import type { BotDifficulty } from "@word-battle/shared";

export interface DifficultyInfo {
  label: string;
  /** AI 가 어떻게 하는지 한 줄 설명 */
  description: string;
}

/** 혼자 연습하기 난이도 안내. 실제 동작은 서버의 BOT_PROFILES 가 정한다. */
export const DIFFICULTY_INFO: Record<BotDifficulty, DifficultyInfo> = {
  EASY: {
    label: "쉬움",
    description: "흔한 단어만 알고 느긋하게 답해요. 가끔 못 맞혀요.",
  },
  NORMAL: {
    label: "보통",
    description: "웬만한 단어는 알고 10초 안팎에 답해요.",
  },
  HARD: {
    label: "어려움",
    description: "사전에 있는 단어는 다 알고 5초 남짓이면 답해요.",
  },
};
