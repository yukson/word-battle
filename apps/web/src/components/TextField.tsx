// apps/web/src/components/TextField.tsx

import { useId, type InputHTMLAttributes } from "react";

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  label: string;
  /** 오류 문구. 있으면 hint 대신 보여 준다. */
  error?: string | undefined;
  hint?: string;
  inputClassName?: string;
}

/** 라벨·도움말·오류 문구가 연결된 입력 칸 */
export function TextField({ label, error, hint, inputClassName = "", ...inputProps }: Props) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? hint;

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-bold">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={message ? messageId : undefined}
        className={`mt-1.5 w-full rounded-md border-2 border-ink bg-white px-3.5 py-3 text-base font-semibold text-ink placeholder:font-medium placeholder:text-ink/35 focus:outline-3 focus:outline-offset-2 focus:outline-cobalt aria-invalid:border-danger ${inputClassName}`}
        {...inputProps}
      />
      {message && (
        <p
          id={messageId}
          className={`mt-1.5 text-sm ${error ? "font-semibold text-danger" : "text-ink/70"}`}
        >
          {message}
        </p>
      )}
    </div>
  );
}
