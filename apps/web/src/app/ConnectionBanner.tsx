// apps/web/src/app/ConnectionBanner.tsx

import type { ConnectionStatus } from "./SocketProvider";

interface Props {
  status: ConnectionStatus;
}

const MESSAGE: Record<Exclude<ConnectionStatus, "connected">, string> = {
  connecting: "서버에 연결하는 중이에요",
  disconnected: "연결이 끊어졌어요. 다시 연결하는 중이에요",
  error: "서버에 연결할 수 없어요. 서버가 켜져 있는지 확인해 주세요",
};

const DOT: Record<Exclude<ConnectionStatus, "connected">, string> = {
  connecting: "bg-signal motion-safe:animate-pulse",
  disconnected: "bg-signal motion-safe:animate-pulse",
  error: "bg-coral",
};

/** 서버와 연결되지 않은 동안 화면 위쪽에 떠 있는 안내 */
export function ConnectionBanner({ status }: Props) {
  if (status === "connected") return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-10 flex justify-center p-3">
      <p
        role="status"
        className="flex max-w-md items-center gap-2.5 rounded-md border-2 border-ink bg-paper px-4 py-2.5 text-sm font-bold shadow-[0_4px_0_var(--color-ink)]"
      >
        <span aria-hidden="true" className={`size-3 shrink-0 rounded-full border-2 border-ink ${DOT[status]}`} />
        {MESSAGE[status]}
      </p>
    </div>
  );
}
