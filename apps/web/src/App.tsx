// apps/web/src/App.tsx

import { GameShell } from "./app/GameShell";
import { SocketProvider } from "./app/SocketProvider";
import { ScreenLayout } from "./components/ScreenLayout";
import { resolveServerUrl } from "./lib/env";

/** 환경변수는 실행 중 바뀌지 않으므로 한 번만 계산한다. */
const server = resolveServerUrl();

export default function App() {
  if (!server.ok) {
    return (
      <ScreenLayout centered>
        <p
          role="alert"
          className="w-full rounded-md border-2 border-ink bg-coral-soft p-4 text-sm font-semibold text-ink shadow-[6px_6px_0_var(--color-ink)]"
        >
          {server.message}
        </p>
      </ScreenLayout>
    );
  }

  return (
    <SocketProvider serverUrl={server.url}>
      <GameShell />
    </SocketProvider>
  );
}
