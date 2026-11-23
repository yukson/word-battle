// apps/web/src/components/Button.tsx

import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "quiet";
type Size = "md" | "sm";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  fullWidth?: boolean;
}

const FOCUS = "focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-ink";

const SOLID_BASE =
  "rounded-md border-2 border-ink font-extrabold transition-transform active:translate-y-1 disabled:cursor-not-allowed disabled:translate-y-0 disabled:border-ink/30 disabled:bg-ink/10 disabled:text-ink/50 disabled:shadow-none";

const SOLID_SIZE: Record<Size, string> = {
  md: "px-4 py-3.5 text-base shadow-[0_5px_0_var(--color-ink)] active:shadow-[0_1px_0_var(--color-ink)]",
  sm: "px-3 py-2 text-sm shadow-[0_3px_0_var(--color-ink)] active:shadow-[0_0_0_var(--color-ink)] active:translate-y-0.5",
};

const VARIANT: Record<Exclude<Variant, "quiet">, string> = {
  primary: "bg-signal text-ink",
  secondary: "bg-paper text-ink",
};

/** 원고지 스타일 버튼. 기본 type 은 "button" 이다 (폼 안에서 의도치 않은 제출 방지). */
export function Button({
  variant = "primary",
  size = "md",
  fullWidth = true,
  type = "button",
  className = "",
  ...rest
}: Props) {
  const width = fullWidth ? "w-full" : "";
  const style =
    variant === "quiet"
      ? "rounded-sm px-1 py-1 text-sm font-bold underline underline-offset-4 disabled:cursor-not-allowed disabled:opacity-50"
      : `${SOLID_BASE} ${SOLID_SIZE[size]} ${VARIANT[variant]}`;

  return <button type={type} className={`${style} ${FOCUS} ${width} ${className}`} {...rest} />;
}
