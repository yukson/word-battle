// apps/web/src/components/Panel.tsx

import type { ReactNode } from "react";

interface Props {
  children: ReactNode;
  className?: string;
  labelledBy?: string;
}

/** 원고지 종이 한 장. 화면의 주요 내용을 담는다. */
export function Panel({ children, className = "", labelledBy }: Props) {
  return (
    <section
      aria-labelledby={labelledBy}
      className={`w-full rounded-md border-2 border-ink bg-paper p-5 shadow-[6px_6px_0_var(--color-ink)] ${className}`}
    >
      {children}
    </section>
  );
}
