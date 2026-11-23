// apps/web/src/components/TitleBoard.tsx

import { ManuscriptCell } from "./ManuscriptCell";

const TITLE = "단어 순발력 배틀";
const WORDS = TITLE.split(" ");

const CELL_STEP_MS = 70;

/** 서비스 이름을 원고지 칸에 한 글자씩 적어 보여 준다. */
export function TitleBoard() {
  let index = 0;

  return (
    <h1 aria-label={TITLE} className="flex flex-wrap justify-center gap-x-5 gap-y-3">
      {WORDS.map((word) => (
        <span key={word} aria-hidden="true" className="flex gap-1.5">
          {Array.from(word).map((syllable) => {
            const delay = index * CELL_STEP_MS;
            index += 1;
            return (
              <ManuscriptCell
                key={`${word}-${delay}`}
                flipInDelayMs={delay}
                className="size-14 text-3xl font-black sm:size-16 sm:text-4xl"
              >
                {syllable}
              </ManuscriptCell>
            );
          })}
        </span>
      ))}
    </h1>
  );
}
