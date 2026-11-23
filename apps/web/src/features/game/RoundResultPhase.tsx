// apps/web/src/features/game/RoundResultPhase.tsx

import { MAX_CONSECUTIVE_DRAWS, RESULT_PHASE_MS, type GameView } from "@word-battle/shared";
import { ManuscriptCell } from "../../components/ManuscriptCell";
import { Panel } from "../../components/Panel";
import { CountdownBar } from "./CountdownBar";
import { ExampleWords } from "./ExampleWords";

interface Props {
  game: GameView;
  myPlayerId: string;
  nameOf: (playerId: string) => string;
  remainingMs: number;
  /** 혼자 연습하기의 상대가 AI 인지 ("AI가 먼저 맞혔어요"처럼 부른다) */
  opponentIsBot: boolean;
}

/** 라운드 결과 5초: 승자·정답 단어·점수를 보여 주고 다음 라운드를 기다린다. */
export function RoundResultPhase({ game, myPlayerId, nameOf, remainingMs, opponentIsBot }: Props) {
  const result = game.lastResult;
  if (!result) return null;

  const iWon = result.winnerPlayerId === myPlayerId;
  let headline: string;
  let detail: string;
  switch (result.outcome) {
    case "WIN":
      headline = iWon
        ? "정답! 1점을 얻었어요"
        : opponentIsBot
          ? "AI가 먼저 맞혔어요"
          : `${nameOf(result.winnerPlayerId ?? "")}님이 먼저 맞혔어요`;
      detail = iWon ? "상대보다 먼저 맞혔어요." : "다음 라운드에서 만회해 보세요.";
      break;
    case "DRAW":
      headline = "아무도 맞히지 못했어요";
      detail = `무승부예요. 연속 무승부 ${game.consecutiveDraws}/${MAX_CONSECUTIVE_DRAWS}`;
      break;
    case "SKIPPED":
      headline = "이번 라운드는 건너뛰어요";
      detail = "단어를 만들 수 있는 글자 조합을 찾지 못했어요.";
      break;
  }

  return (
    <Panel className="flex flex-col items-center gap-5 text-center">
      <div role="status">
        <h2 className="text-2xl font-black">{headline}</h2>
        <p className="mt-1 text-sm text-ink/75">{detail}</p>
      </div>

      {result.word && (
        <p aria-label={`정답 단어 ${result.word}`} className="flex flex-wrap justify-center gap-1.5">
          {Array.from(result.word).map((char, index) => (
            <ManuscriptCell
              key={`${index}-${char}`}
              tone={iWon ? "ok" : "paper"}
              flipInDelayMs={index * 60}
              className="size-12 text-2xl font-black"
            >
              <span aria-hidden="true">{char}</span>
            </ManuscriptCell>
          ))}
        </p>
      )}

      {result.frontLetter && result.backLetter && (
        <p className="text-sm text-ink/70">
          앞 글자 {result.frontLetter}, 뒤 글자 {result.backLetter}
        </p>
      )}

      {result.outcome === "DRAW" && <ExampleWords words={result.exampleWords} />}

      <CountdownBar remainingMs={remainingMs} totalMs={RESULT_PHASE_MS} label="다음 라운드까지" />
    </Panel>
  );
}
