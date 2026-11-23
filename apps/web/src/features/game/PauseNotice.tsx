// apps/web/src/features/game/PauseNotice.tsx

import type { GamePauseView } from "@word-battle/shared";
import { seconds } from "./labels";
import { useCountdown } from "./useCountdown";

interface Props {
  paused: GamePauseView;
  clockOffset: number;
  nameOf: (playerId: string) => string;
}

/** 상대 연결이 끊겨 게임이 멈춘 동안 보여 주는 안내 (기획서 §5.2) */
export function PauseNotice({ paused, clockOffset, nameOf }: Props) {
  const remainingMs = useCountdown(paused.deadline, clockOffset);
  const names = paused.waitingForPlayerIds.map(nameOf).join(", ");

  return (
    <section
      role="status"
      aria-live="polite"
      className="w-full rounded-md border-2 border-ink bg-signal-soft px-4 py-3 shadow-[0_4px_0_var(--color-ink)]"
    >
      <p className="flex items-center gap-2.5 font-extrabold">
        <span aria-hidden="true" className="size-3 shrink-0 rounded-full border-2 border-ink bg-coral motion-safe:animate-pulse" />
        {names}님의 연결이 끊어져 게임을 멈췄어요
      </p>
      <p className="mt-1 text-sm">
        <span className="font-black tabular-nums">{seconds(remainingMs)}초</span> 안에 돌아오면 남은 시간부터 이어서
        진행하고, 돌아오지 않으면 남아 있는 쪽이 이겨요.
      </p>
    </section>
  );
}
