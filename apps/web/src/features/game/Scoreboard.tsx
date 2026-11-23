// apps/web/src/features/game/Scoreboard.tsx

interface Side {
  name: string;
  score: number;
}

interface Props {
  me: Side;
  opponent: Side;
  roundNumber: number;
  targetScore: number;
}

/** 화면 위쪽 점수판: 나 / 라운드 / 상대 */
export function Scoreboard({ me, opponent, roundNumber, targetScore }: Props) {
  return (
    <section
      aria-label={`점수: 나 ${me.score}점, ${opponent.name} ${opponent.score}점`}
      className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-md border-2 border-ink bg-paper px-4 py-3 shadow-[0_4px_0_var(--color-ink)]"
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-bold text-ink/70">{me.name} (나)</p>
        <p className="text-3xl font-black tabular-nums">{me.score}</p>
      </div>
      <div className="text-center">
        <p className="text-sm font-extrabold">라운드 {roundNumber}</p>
        <p className="text-xs text-ink/70">{targetScore}점 먼저</p>
      </div>
      <div className="min-w-0 text-right">
        <p className="truncate text-sm font-bold text-ink/70">{opponent.name}</p>
        <p className="text-3xl font-black tabular-nums">{opponent.score}</p>
      </div>
    </section>
  );
}
