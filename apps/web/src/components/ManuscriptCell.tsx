// apps/web/src/components/ManuscriptCell.tsx

import type { CSSProperties, ReactNode } from "react";

export type CellTone = "paper" | "empty" | "ok" | "warn" | "bad";

interface Props {
  children?: ReactNode;
  tone?: CellTone;
  /** 크기·글자 크기·굵기 지정용 클래스 */
  className?: string;
  /** 칸이 뒤집히며 나타나는 연출. 지정하면 해당 지연(ms) 후 시작한다. */
  flipInDelayMs?: number;
}

const TONE_STYLE: Record<CellTone, string> = {
  paper: "border-ink bg-paper text-ink shadow-[0_4px_0_var(--color-ink)]",
  ok: "border-ink bg-ok-soft text-ink shadow-[0_3px_0_var(--color-ink)]",
  warn: "border-ink bg-signal-soft text-ink shadow-[0_3px_0_var(--color-ink)]",
  bad: "border-ink bg-coral-soft text-ink shadow-[0_3px_0_var(--color-ink)]",
  empty: "border-dashed border-ink/30 bg-transparent text-ink/40",
};

/** 정사각형 원고지 칸 하나. 제목 글자, 방 코드, 플레이어 머리글자 등에 공통으로 쓴다. */
export function ManuscriptCell({ children, tone = "paper", className = "", flipInDelayMs }: Props) {
  const style: CSSProperties | undefined =
    flipInDelayMs === undefined
      ? undefined
      : ({ "--cell-delay": `${flipInDelayMs}ms` } as CSSProperties);

  return (
    <span
      style={style}
      className={`grid aspect-square shrink-0 select-none place-items-center rounded-[4px] border-2 leading-none ${TONE_STYLE[tone]} ${flipInDelayMs !== undefined ? "cell-in" : ""} ${className}`}
    >
      {children}
    </span>
  );
}
