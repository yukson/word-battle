// apps/web/src/components/ScreenLayout.tsx

import type { ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** 화면 제목. 있으면 상단에 뒤로 가기 버튼과 함께 표시한다. */
  title?: string;
  onBack?: () => void;
  backLabel?: string;
  /** 내용이 적은 화면(메인)은 세로 가운데 정렬한다. */
  centered?: boolean;
}

/** 모든 화면이 공유하는 바깥 틀 (모바일 폭 기준, 데스크톱에서는 가운데 정렬) */
export function ScreenLayout({ children, title, onBack, backLabel = "처음으로", centered = false }: Props) {
  return (
    <main
      className={`mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-4 py-10 ${centered ? "items-center justify-center" : ""}`}
    >
      {title && (
        <header className="flex flex-col items-start gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="rounded-sm text-sm font-bold text-white/85 underline underline-offset-4 hover:text-white focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-white"
            >
              {backLabel}
            </button>
          )}
          <h1 className="text-3xl font-black text-white">{title}</h1>
        </header>
      )}
      {children}
    </main>
  );
}
