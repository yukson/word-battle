// apps/web/src/features/room/PlayerList.tsx

import { MAX_PLAYERS, type PlayerView } from "@word-battle/shared";
import { ManuscriptCell } from "../../components/ManuscriptCell";

interface Props {
  players: PlayerView[];
  myPlayerId: string;
}

type TagTone = "host" | "ready" | "waiting" | "offline";

const TAG_STYLE: Record<TagTone, string> = {
  host: "bg-cobalt text-white",
  ready: "bg-ok-soft text-ink",
  waiting: "bg-white text-ink",
  offline: "bg-coral-soft text-ink",
};

function statusOf(player: PlayerView): { tone: TagTone; label: string } {
  if (!player.connected) return { tone: "offline", label: "연결 끊김" };
  if (player.isBot) return { tone: "ready", label: "AI" };
  if (player.isHost) return { tone: "host", label: "방장" };
  return player.ready ? { tone: "ready", label: "준비 완료" } : { tone: "waiting", label: "준비 중" };
}

/** 대기실 플레이어 2자리. 빈 자리는 점선 칸으로 보여 준다. */
export function PlayerList({ players, myPlayerId }: Props) {
  const emptySlots = Math.max(0, MAX_PLAYERS - players.length);

  return (
    <ul className="divide-y-2 divide-dashed divide-ink/15" aria-label="참가자">
      {players.map((player) => {
        const status = statusOf(player);
        const initial = Array.from(player.nickname)[0] ?? "?";
        const isMe = player.playerId === myPlayerId;
        return (
          <li key={player.playerId} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
            <ManuscriptCell
              tone={player.connected ? "paper" : "bad"}
              className="size-11 text-xl font-black"
            >
              <span aria-hidden="true">{initial}</span>
            </ManuscriptCell>
            <p className="min-w-0 flex-1">
              <span className="block truncate text-lg font-extrabold">{player.nickname}</span>
              <span className="block text-sm text-ink/70">
                {player.connected
                  ? `${player.isHost ? "방장" : player.isBot ? "연습 상대" : "참가자"}${isMe ? " · 나" : ""}`
                  : "30초 안에 돌아오지 않으면 나간 것으로 처리돼요"}
              </span>
            </p>
            <span
              className={`shrink-0 rounded-full border-2 border-ink px-3 py-1 text-sm font-bold ${TAG_STYLE[status.tone]}`}
            >
              {status.label}
            </span>
          </li>
        );
      })}
      {Array.from({ length: emptySlots }, (_, index) => (
        <li key={`empty-${index}`} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
          <ManuscriptCell tone="empty" className="size-11 text-xl font-black">
            <span aria-hidden="true">?</span>
          </ManuscriptCell>
          <p className="min-w-0 flex-1 text-ink/70">
            <span className="block font-bold">상대를 기다리는 중이에요</span>
            <span className="block text-sm">위 방 코드를 상대에게 알려 주세요.</span>
          </p>
        </li>
      ))}
    </ul>
  );
}
