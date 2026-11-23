// apps/server/src/domain/game/bot.ts

import type { BotDifficulty } from "@word-battle/shared";

/**
 * 혼자 연습하기의 AI 상대 성향.
 * 시간은 단계 길이에 대한 비율이라서 테스트처럼 단계 시간을 줄여도 같은 비율로 움직인다.
 */
export interface BotProfile {
  /** 화면에 보이는 AI 이름 */
  nickname: string;
  /** 글자 선택 단계에서 "골랐어요"가 표시되는 시점 (글자 선택 시간에 대한 비율) */
  letterAt: { min: number; max: number };
  /** 단어 입력이 시작된 뒤 정답을 내는 시점 (단어 입력 시간에 대한 비율) */
  wordAt: { min: number; max: number };
  /** 이 순위(빈도 목록 순위) 안의 단어만 안다. null 이면 사전의 모든 단어를 안다. */
  maxRank: number | null;
  /** 라운드마다 아예 답을 못 낼 확률(%) */
  missPercent: number;
  /** 아는 단어 중 이만큼 자주 쓰는 단어 안에서 무작위로 고른다. */
  choiceWindow: number;
}

export const BOT_PROFILES: Record<BotDifficulty, BotProfile> = {
  EASY: {
    nickname: "AI 쉬움",
    letterAt: { min: 0.3, max: 0.8 },
    wordAt: { min: 0.45, max: 0.8 },
    maxRank: 3_000,
    missPercent: 25,
    choiceWindow: 3,
  },
  NORMAL: {
    nickname: "AI 보통",
    letterAt: { min: 0.2, max: 0.6 },
    wordAt: { min: 0.27, max: 0.53 },
    maxRank: 15_000,
    missPercent: 10,
    choiceWindow: 5,
  },
  HARD: {
    nickname: "AI 어려움",
    letterAt: { min: 0.1, max: 0.4 },
    wordAt: { min: 0.13, max: 0.3 },
    maxRank: null,
    missPercent: 0,
    choiceWindow: 8,
  },
};

/** 방에 들어 있는 AI 상대 */
export interface RoomBot {
  playerId: string;
  difficulty: BotDifficulty;
}
