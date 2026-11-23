// apps/web/src/features/room/RoomCodeCells.tsx

import { ManuscriptCell } from "../../components/ManuscriptCell";

interface Props {
  code: string;
}

/**
 * 방 코드를 원고지 칸에 한 글자씩 보여 준다.
 * 고정폭 글꼴 + 빗금 0 으로 O/0, I/1 을 구분한다.
 */
export function RoomCodeCells({ code }: Props) {
  return (
    <p aria-label={`방 코드 ${Array.from(code).join(" ")}`} className="flex justify-center gap-1.5">
      {Array.from(code).map((char, index) => (
        <ManuscriptCell
          key={`${index}-${char}`}
          className="size-11 font-mono text-2xl font-extrabold slashed-zero sm:size-12 sm:text-[1.7rem]"
        >
          <span aria-hidden="true">{char}</span>
        </ManuscriptCell>
      ))}
    </p>
  );
}
