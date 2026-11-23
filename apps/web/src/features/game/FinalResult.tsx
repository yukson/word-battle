// apps/web/src/features/game/FinalResult.tsx

import { useEffect, useState } from "react";
import { MAX_CONSECUTIVE_DRAWS, type BotDifficulty, type GameMode, type GameView } from "@word-battle/shared";
import { Button } from "../../components/Button";
import { ManuscriptCell } from "../../components/ManuscriptCell";
import { Panel } from "../../components/Panel";
import { formatRecord, recordSoloResult, type RecordedResult } from "../../lib/soloRecords";
import { DIFFICULTY_INFO } from "../room/difficulties";
import { ExampleWords } from "./ExampleWords";

interface Props {
  game: GameView;
  myPlayerId: string;
  nameOf: (playerId: string) => string;
  /** 방이 이미 닫혔으면 재대결 대신 처음으로 돌아가기만 보여 준다. */
  roomClosed: boolean;
  /** 방이 닫힌 이유 안내 */
  closedNotice: string | null;
  leaving: boolean;
  /** 혼자 연습하기면 모드와 AI 난이도 (기록을 남기고 바로 다시 하기를 보여 준다) */
  solo: { mode: GameMode; difficulty: BotDifficulty } | null;
  /** 다시 하기 요청 중이거나 연결이 끊겨 누를 수 없는 상태 */
  restarting: boolean;
  onRestart: () => void;
  onRematch: () => void;
  onLeave: () => void;
  onHome: () => void;
}

/** 최종 결과: 승자, 점수, 총 라운드 수, 재대결·나가기 (기획서 §6.3) */
export function FinalResult({
  game,
  myPlayerId,
  nameOf,
  roomClosed,
  closedNotice,
  leaving,
  solo,
  restarting,
  onRestart,
  onRematch,
  onLeave,
  onHome,
}: Props) {
  const final = game.final;
  const [recorded, setRecorded] = useState<RecordedResult | null>(null);

  // 혼자 연습하기 결과를 이 기기에 한 번만 기록한다.
  const soloMode = solo?.mode ?? null;
  const soloDifficulty = solo?.difficulty ?? null;
  const winnerId = final?.winnerPlayerId;
  useEffect(() => {
    if (!soloMode || !soloDifficulty || winnerId === undefined) return;
    const outcome = winnerId === null ? "DRAW" : winnerId === myPlayerId ? "WIN" : "LOSS";
    setRecorded(recordSoloResult(game.gameId, soloMode, soloDifficulty, outcome));
  }, [game.gameId, soloMode, soloDifficulty, winnerId, myPlayerId]);

  if (!final) return null;

  const winner = final.winnerPlayerId;
  const headline = winner === null ? "무승부예요" : winner === myPlayerId ? "이겼어요!" : "아쉽게 졌어요";
  const headlineCells = Array.from(headline.replace(/[!\s]/g, ""));

  let reason: string;
  switch (final.reason) {
    case "TARGET_SCORE":
      if (solo) {
        reason =
          winner === myPlayerId
            ? `목표 점수 ${game.targetScore}점에 먼저 도달했어요.`
            : `AI가 목표 점수 ${game.targetScore}점에 먼저 도달했어요.`;
      } else {
        reason = `${nameOf(winner ?? "")}님이 목표 점수 ${game.targetScore}점에 먼저 도달했어요.`;
      }
      break;
    case "CONSECUTIVE_DRAWS":
      reason = `무승부가 ${MAX_CONSECUTIVE_DRAWS}번 이어져서 지금까지의 점수로 승부를 정했어요.`;
      break;
    case "OPPONENT_LEFT":
      reason = "상대가 게임을 나가서 남아 있는 쪽의 승리로 끝났어요.";
      break;
    case "OPPONENT_DISCONNECTED":
      reason =
        winner === null
          ? "두 사람 모두 연결이 끊긴 채 돌아오지 않아 게임이 끝났어요."
          : "상대가 연결이 끊긴 뒤 30초 안에 돌아오지 않아 남아 있는 쪽의 승리로 끝났어요.";
      break;
  }

  const scoreRows = Object.entries(game.scores).sort(([a], [b]) => (a === myPlayerId ? -1 : b === myPlayerId ? 1 : 0));

  return (
    <Panel className="flex flex-col items-center gap-6 text-center">
      <h2 aria-label={headline} className="flex flex-wrap justify-center gap-1.5">
        {headlineCells.map((char, index) => (
          <ManuscriptCell
            key={`${index}-${char}`}
            tone={winner === myPlayerId ? "ok" : winner === null ? "warn" : "paper"}
            flipInDelayMs={index * 80}
            className="size-14 text-3xl font-black"
          >
            <span aria-hidden="true">{char}</span>
          </ManuscriptCell>
        ))}
      </h2>

      <p className="text-sm text-ink/80">{reason}</p>

      {final.reason === "CONSECUTIVE_DRAWS" && game.lastResult?.outcome === "DRAW" && (
        <ExampleWords words={game.lastResult.exampleWords} />
      )}

      <dl className="grid w-full grid-cols-2 gap-3">
        {scoreRows.map(([playerId, score]) => (
          <div key={playerId} className="rounded-md border-2 border-ink bg-white px-3 py-3">
            <dt className="truncate text-sm font-bold text-ink/70">
              {nameOf(playerId)}
              {playerId === myPlayerId ? " (나)" : ""}
            </dt>
            <dd className="text-3xl font-black tabular-nums">{score}점</dd>
          </div>
        ))}
      </dl>
      <p className="-mt-3 text-sm text-ink/70">총 {final.totalRounds}라운드</p>

      {solo && recorded && (
        <div className="w-full rounded-md border-2 border-dashed border-ink/30 px-3 py-2.5 text-sm">
          <p className="font-bold">
            {DIFFICULTY_INFO[solo.difficulty].label} 전적 {formatRecord(recorded.record)}
            {recorded.record.streak > 1 ? `, 지금 ${recorded.record.streak}연승` : ""}
          </p>
          {recorded.newBestStreak && recorded.record.bestStreak > 1 ? (
            <p className="font-semibold text-cobalt">최고 연승 기록을 새로 썼어요!</p>
          ) : (
            <p className="text-ink/70">최고 {recorded.record.bestStreak}연승</p>
          )}
        </div>
      )}

      {roomClosed ? (
        <div className="flex w-full flex-col gap-2">
          <p className="text-sm font-semibold">{closedNotice ?? "방이 닫혔어요."}</p>
          <Button onClick={onHome}>처음으로</Button>
        </div>
      ) : solo ? (
        <div className="flex w-full flex-col gap-3">
          <Button onClick={onRestart} disabled={leaving || restarting}>
            다시 하기
          </Button>
          <Button variant="secondary" onClick={onLeave} disabled={leaving}>
            {leaving ? "나가는 중…" : "그만하기"}
          </Button>
        </div>
      ) : (
        <div className="flex w-full flex-col gap-3">
          <Button onClick={onRematch} disabled={leaving}>
            재대결
          </Button>
          <Button variant="secondary" onClick={onLeave} disabled={leaving}>
            {leaving ? "나가는 중…" : "방 나가기"}
          </Button>
          <p className="text-sm text-ink/70">재대결은 대기실에서 다시 준비하면 시작할 수 있어요.</p>
        </div>
      )}
    </Panel>
  );
}
