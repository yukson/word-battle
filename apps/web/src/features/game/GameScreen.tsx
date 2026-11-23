// apps/web/src/features/game/GameScreen.tsx

import { useState } from "react";
import type { EmptyPayload, GameView, RoomSnapshot } from "@word-battle/shared";
import { Button } from "../../components/Button";
import { ScreenLayout } from "../../components/ScreenLayout";
import type { ClientResult } from "../../lib/request";
import { FinalResult } from "./FinalResult";
import { LetterPhase } from "./LetterPhase";
import { PauseNotice } from "./PauseNotice";
import { RoundResultPhase } from "./RoundResultPhase";
import { Scoreboard } from "./Scoreboard";
import { useCountdown } from "./useCountdown";
import { WordPhase } from "./WordPhase";

interface Props {
  game: GameView;
  room: RoomSnapshot;
  myPlayerId: string;
  clockOffset: number;
  connected: boolean;
  roomClosed: boolean;
  /** 방이 닫혔을 때 결과 화면에 보여 줄 안내 */
  closedNotice: string | null;
  /** 지금은 방에 없는 플레이어까지 포함한 이름 목록 */
  nicknames: Record<string, string>;
  onLetter: (letter: string) => Promise<ClientResult<GameView>>;
  onWord: (word: string) => Promise<ClientResult<GameView>>;
  onRematch: () => void;
  /** 혼자 연습하기: 대기실을 거치지 않고 바로 새 게임을 시작한다. */
  onRestart: () => Promise<ClientResult<GameView>>;
  onLeave: () => Promise<ClientResult<EmptyPayload>>;
  onHome: () => void;
}

/** 게임 화면: 점수판 + 단계별 화면 + 게임 나가기 */
export function GameScreen({
  game,
  room,
  myPlayerId,
  clockOffset,
  connected,
  roomClosed,
  closedNotice,
  nicknames,
  onLetter,
  onWord,
  onRematch,
  onRestart,
  onLeave,
  onHome,
}: Props) {
  const liveRemainingMs = useCountdown(game.phaseEndsAt, clockOffset);
  // 멈춘 동안에는 멈춘 시점의 남은 시간을 그대로 보여 준다.
  const remainingMs = game.paused ? game.paused.remainingMs : liveRemainingMs;
  // 연결이 끊겼거나 상대를 기다리는 동안에는 입력을 막는다.
  const interactive = connected && game.paused === null;
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [restarting, setRestarting] = useState(false);
  const solo = room.botDifficulty !== null;

  const nameOf = (playerId: string): string =>
    room.players.find((player) => player.playerId === playerId)?.nickname ?? nicknames[playerId] ?? "상대";
  const opponentId = Object.keys(game.scores).find((id) => id !== myPlayerId) ?? "";
  const finished = game.phase === "FINISHED";

  const leave = async (): Promise<void> => {
    if (leaving) return;
    setLeaving(true);
    setLeaveError(null);
    try {
      const result = await onLeave();
      if (!result.ok) setLeaveError(result.error.message);
    } finally {
      setLeaving(false);
    }
  };

  const restart = async (): Promise<void> => {
    if (restarting || leaving) return;
    setRestarting(true);
    setLeaveError(null);
    try {
      const result = await onRestart();
      if (!result.ok) setLeaveError(result.error.message);
    } finally {
      setRestarting(false);
    }
  };

  const renderPhase = () => {
    switch (game.phase) {
      case "LETTER_INPUT":
        return (
          <LetterPhase
            game={game}
            mode={room.mode}
            remainingMs={remainingMs}
            connected={interactive}
            onSubmit={onLetter}
          />
        );
      case "WORD_INPUT":
        return (
          <WordPhase game={game} mode={room.mode} remainingMs={remainingMs} connected={interactive} onSubmit={onWord} />
        );
      case "ROUND_RESULT":
        return (
          <RoundResultPhase
            game={game}
            myPlayerId={myPlayerId}
            nameOf={nameOf}
            remainingMs={remainingMs}
            opponentIsBot={solo}
          />
        );
      case "FINISHED":
        return (
          <FinalResult
            game={game}
            myPlayerId={myPlayerId}
            nameOf={nameOf}
            roomClosed={roomClosed}
            closedNotice={closedNotice}
            leaving={leaving}
            solo={room.botDifficulty === null ? null : { mode: room.mode, difficulty: room.botDifficulty }}
            restarting={restarting || !connected}
            onRestart={() => void restart()}
            onRematch={onRematch}
            onLeave={() => void leave()}
            onHome={onHome}
          />
        );
    }
  };

  return (
    <ScreenLayout>
      <Scoreboard
        me={{ name: nameOf(myPlayerId), score: game.scores[myPlayerId] ?? 0 }}
        opponent={{ name: nameOf(opponentId), score: game.scores[opponentId] ?? 0 }}
        roundNumber={game.roundNumber}
        targetScore={game.targetScore}
      />

      {game.paused && game.phase !== "FINISHED" && (
        <PauseNotice paused={game.paused} clockOffset={clockOffset} nameOf={nameOf} />
      )}

      {renderPhase()}

      {leaveError && (
        <p role="alert" className="text-center text-sm font-semibold text-white">
          {leaveError}
        </p>
      )}

      {!finished && (
        <div className="flex flex-col items-center gap-2 text-white">
          {confirmingLeave && (
            <p role="alert" className="text-center text-sm font-semibold">
              {solo ? "지금 나가면 이번 판은 기록되지 않고 끝나요." : "지금 나가면 상대의 승리로 게임이 끝나요."}
            </p>
          )}
          <div className="flex gap-4">
            <Button
              variant="quiet"
              fullWidth={false}
              disabled={leaving}
              onClick={() => (confirmingLeave ? void leave() : setConfirmingLeave(true))}
              className="text-white focus-visible:outline-white"
            >
              {confirmingLeave ? "그래도 나가기" : "게임 나가기"}
            </Button>
            {confirmingLeave && (
              <Button
                variant="quiet"
                fullWidth={false}
                onClick={() => setConfirmingLeave(false)}
                className="text-white/80 focus-visible:outline-white"
              >
                계속하기
              </Button>
            )}
          </div>
        </div>
      )}
    </ScreenLayout>
  );
}
