// apps/web/src/features/game/useCountdown.ts

import { useEffect, useState } from "react";

const TICK_MS = 100;

/**
 * 서버 마감 시각까지 남은 시간(ms). 표시용이며 판정은 서버가 한다 (기획서 §8.3).
 * clockOffset(서버 시각 - 내 시각)으로 기기 시계가 틀려도 서버 기준으로 맞춘다.
 */
export function useCountdown(endsAt: number | null, clockOffset: number): number {
  const remainingNow = (): number =>
    endsAt === null ? 0 : Math.max(0, endsAt - (Date.now() + clockOffset));

  const [remaining, setRemaining] = useState(remainingNow);

  useEffect(() => {
    const compute = (): number => (endsAt === null ? 0 : Math.max(0, endsAt - (Date.now() + clockOffset)));
    setRemaining(compute());
    if (endsAt === null) return;

    const timer = window.setInterval(() => {
      const next = compute();
      setRemaining(next);
      if (next <= 0) window.clearInterval(timer);
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [endsAt, clockOffset]);

  return remaining;
}
