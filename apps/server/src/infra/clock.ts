// apps/server/src/infra/clock.ts

import { randomInt } from "node:crypto";

/** 서버 시각과 타이머. 테스트에서는 가짜 타이머로 시간을 앞당긴다. */
export interface Scheduler {
  now(): number;
  schedule(callback: () => void, delayMs: number): unknown;
  cancel(handle: unknown): void;
}

/** 전역 Date/setTimeout 을 호출 시점에 참조하므로 vitest 가짜 타이머와도 함께 동작한다. */
export const systemScheduler: Scheduler = {
  now: () => Date.now(),
  schedule: (callback, delayMs) => setTimeout(callback, delayMs),
  cancel: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** 랜덤 글자 선택용 난수. 테스트에서는 정해진 값을 돌려주는 구현을 쓴다. */
export interface RandomSource {
  /** 0 이상 maxExclusive 미만의 정수 */
  int(maxExclusive: number): number;
}

export const cryptoRandom: RandomSource = {
  int: (maxExclusive) => randomInt(maxExclusive),
};
