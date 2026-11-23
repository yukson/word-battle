// apps/web/src/features/room/LobbyScreen.tsx

import { useEffect, useState } from "react";
import type { EmptyPayload, GameView, RoomSnapshot } from "@word-battle/shared";
import { Button } from "../../components/Button";
import { Panel } from "../../components/Panel";
import { ScreenLayout } from "../../components/ScreenLayout";
import type { ClientResult } from "../../lib/request";
import { DIFFICULTY_INFO } from "./difficulties";
import { MODE_INFO } from "./modes";
import { PlayerList } from "./PlayerList";
import { RoomCodeCells } from "./RoomCodeCells";

interface Props {
  room: RoomSnapshot;
  myPlayerId: string;
  connected: boolean;
  onReady: (ready: boolean) => Promise<ClientResult<RoomSnapshot>>;
  onLeave: () => Promise<ClientResult<EmptyPayload>>;
  onStart: () => Promise<ClientResult<GameView>>;
}

type CopyState = "idle" | "copied" | "failed";

const COPY_FEEDBACK_MS = 2000;

/** 방장 화면에서 시작 버튼 아래에 보여 줄 안내 */
function hostHint(room: RoomSnapshot): string {
  if (room.botDifficulty !== null) return "AI가 기다리고 있어요. 준비되면 시작하세요.";
  const guest = room.players.find((player) => !player.isHost);
  if (!guest) return "상대가 들어오면 시작할 수 있어요.";
  if (!guest.connected) return "상대의 연결이 끊어졌어요.";
  if (!guest.ready) return "상대가 준비하면 시작할 수 있어요.";
  return "상대가 준비를 마쳤어요. 게임을 시작해 보세요.";
}

/** 대기실: 방 코드, 참가자, 설정 요약, 준비/시작, 나가기 */
export function LobbyScreen({ room, myPlayerId, connected, onReady, onLeave, onStart }: Props) {
  const me = room.players.find((player) => player.playerId === myPlayerId);
  const amHost = me?.isHost ?? false;
  const solo = room.botDifficulty !== null;

  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmingLeave, setConfirmingLeave] = useState(false);

  useEffect(() => {
    if (copyState === "idle") return;
    const timer = window.setTimeout(() => setCopyState("idle"), COPY_FEEDBACK_MS);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  const copyCode = async (): Promise<void> => {
    try {
      if (!navigator.clipboard) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(room.roomCode);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  };

  /** 요청 하나를 실행하고 실패하면 문구를 보여 준다. */
  const run = async (action: () => Promise<ClientResult<unknown>>): Promise<void> => {
    if (pending) return;
    setPending(true);
    setActionError(null);
    try {
      const result = await action();
      if (!result.ok) setActionError(result.error.message);
    } finally {
      setPending(false);
    }
  };

  const handleLeave = (): void => {
    // 방장이 나가면 방이 닫혀 상대도 나가게 되므로 한 번 더 확인한다. 혼자 연습하기는 바로 나간다.
    if (amHost && !solo && !confirmingLeave) {
      setConfirmingLeave(true);
      return;
    }
    void run(onLeave);
  };

  const modeInfo = MODE_INFO[room.mode];
  const disabled = !connected || pending;

  return (
    <ScreenLayout title={solo ? "혼자 연습하기" : room.status === "FINISHED" ? "재대결 준비" : "대기실"}>
      {!solo && (
        <Panel className="flex flex-col items-center gap-4" labelledBy="room-code-heading">
          <h2 id="room-code-heading" className="text-sm font-bold text-ink/70">
            방 코드
          </h2>
          <RoomCodeCells code={room.roomCode} />
          <Button variant="secondary" size="sm" fullWidth={false} onClick={() => void copyCode()}>
            {copyState === "copied" ? "복사했어요" : "코드 복사"}
          </Button>
          {copyState === "failed" && (
            <p role="alert" className="text-center text-sm font-semibold text-danger">
              복사하지 못했어요. 코드를 직접 알려 주세요.
            </p>
          )}
        </Panel>
      )}

      <Panel className="flex flex-col gap-5" labelledBy="players-heading">
        <h2 id="players-heading" className="sr-only">
          참가자와 설정
        </h2>
        <PlayerList players={room.players} myPlayerId={myPlayerId} />

        <dl className="grid grid-cols-2 gap-3 border-t-2 border-ink/15 pt-4 text-sm">
          <div>
            <dt className="text-ink/70">게임 모드</dt>
            <dd className="text-base font-extrabold">{modeInfo.label}</dd>
          </div>
          <div>
            <dt className="text-ink/70">목표 점수</dt>
            <dd className="text-base font-extrabold">{room.targetScore}점</dd>
          </div>
          <div>
            <dt className="text-ink/70">정답 힌트</dt>
            <dd className="text-base font-extrabold">{room.hintEnabled ? "켜짐" : "꺼짐"}</dd>
          </div>
          {room.botDifficulty !== null && (
            <div>
              <dt className="text-ink/70">AI 난이도</dt>
              <dd className="text-base font-extrabold">{DIFFICULTY_INFO[room.botDifficulty].label}</dd>
            </div>
          )}
        </dl>

        <div className="flex flex-col gap-2">
          {amHost ? (
            <>
              <Button disabled={disabled || !room.canStart} onClick={() => void run(onStart)}>
                {pending ? "시작하는 중…" : solo ? "시작하기" : "게임 시작"}
              </Button>
              <p className="text-center text-sm text-ink/70">{hostHint(room)}</p>
            </>
          ) : (
            <>
              <Button
                variant={me?.ready ? "secondary" : "primary"}
                disabled={disabled}
                onClick={() => void run(() => onReady(!me?.ready))}
              >
                {me?.ready ? "준비 취소" : "준비하기"}
              </Button>
              <p className="text-center text-sm text-ink/70">
                {me?.ready
                  ? "방장이 게임을 시작하기를 기다리는 중이에요."
                  : "준비하기를 누르면 방장이 게임을 시작할 수 있어요."}
              </p>
            </>
          )}
          {actionError && (
            <p role="alert" className="text-center text-sm font-semibold text-danger">
              {actionError}
            </p>
          )}
        </div>
      </Panel>

      <div className="flex flex-col items-center gap-3 text-white">
        {confirmingLeave && (
          <p role="alert" className="text-center text-sm font-semibold">
            방장이 나가면 방이 닫히고 상대도 함께 나가게 돼요.
          </p>
        )}
        <div className="flex gap-4">
          <Button
            variant="quiet"
            fullWidth={false}
            disabled={disabled}
            onClick={handleLeave}
            className="text-white focus-visible:outline-white"
          >
            {solo ? "그만하기" : confirmingLeave ? "방 닫고 나가기" : "방 나가기"}
          </Button>
          {confirmingLeave && (
            <Button
              variant="quiet"
              fullWidth={false}
              onClick={() => setConfirmingLeave(false)}
              className="text-white/80 focus-visible:outline-white"
            >
              취소
            </Button>
          )}
        </div>
      </div>
    </ScreenLayout>
  );
}
