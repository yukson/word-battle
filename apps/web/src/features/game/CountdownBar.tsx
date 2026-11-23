// apps/web/src/features/game/CountdownBar.tsx

import { seconds } from "./labels";

interface Props {
  remainingMs: number;
  totalMs: number;
  /** 이 시간 이하로 남으면 경고 색으로 바꾼다. */
  warnBelowMs?: number;
  label: string;
}

/** 남은 시간 숫자 + 줄어드는 막대 */
export function CountdownBar({ remainingMs, totalMs, warnBelowMs = 0, label }: Props) {
  const ratio = totalMs > 0 ? Math.min(1, Math.max(0, remainingMs / totalMs)) : 0;
  const warn = remainingMs <= warnBelowMs;

  return (
    <div className="w-full">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-bold text-ink/70">{label}</span>
        <span className={`text-2xl font-black tabular-nums ${warn ? "text-danger" : ""}`}>
          {seconds(remainingMs)}
          <span className="ml-0.5 text-sm font-bold">초</span>
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={seconds(totalMs)}
        aria-valuenow={seconds(remainingMs)}
        className="mt-1.5 h-3 w-full overflow-hidden rounded-full border-2 border-ink bg-white"
      >
        <div
          className={`h-full transition-[width] duration-100 ease-linear ${warn ? "bg-coral" : "bg-signal"}`}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
    </div>
  );
}
