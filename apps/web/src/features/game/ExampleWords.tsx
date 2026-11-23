// apps/web/src/features/game/ExampleWords.tsx

interface Props {
  words: readonly string[];
}

/** 아무도 맞히지 못한 라운드에서 "이런 단어가 있었어요" 예시를 보여 준다. */
export function ExampleWords({ words }: Props) {
  if (words.length === 0) return null;

  return (
    <section aria-label="정답 예시" className="w-full rounded-md border-2 border-dashed border-ink/40 bg-white/70 px-3 py-3">
      <h3 className="text-sm font-bold text-ink/70">이런 단어가 있었어요</h3>
      <ul className="mt-2 flex flex-wrap justify-center gap-2">
        {words.map((word) => (
          <li key={word} className="rounded-md border-2 border-ink bg-white px-3 py-1 text-lg font-black">
            {word}
          </li>
        ))}
      </ul>
    </section>
  );
}
