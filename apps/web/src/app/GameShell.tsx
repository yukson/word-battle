// apps/web/src/app/GameShell.tsx

import { ScreenLayout } from "../components/ScreenLayout";
import { TitleBoard } from "../components/TitleBoard";
import { GameScreen } from "../features/game/GameScreen";
import { CreateRoomScreen } from "../features/room/CreateRoomScreen";
import { HomeScreen } from "../features/room/HomeScreen";
import { JoinRoomScreen } from "../features/room/JoinRoomScreen";
import { LobbyScreen } from "../features/room/LobbyScreen";
import { useRoomSession } from "../features/room/useRoomSession";
import { ConnectionBanner } from "./ConnectionBanner";
import { useSocket } from "./SocketProvider";

/** 연결 상태 안내 + 현재 화면 */
export function GameShell() {
  const { socket, status } = useSocket();
  const session = useRoomSession(socket);
  const { state } = session;
  const connected = status === "connected";

  const home = (
    <HomeScreen
      notice={state.notice}
      onCreate={() => session.navigate("create")}
      onJoin={() => session.navigate("join")}
      onSolo={() => session.navigate("solo")}
    />
  );

  const renderScreen = () => {
    switch (session.screen) {
      case "resuming":
        return (
          <ScreenLayout centered>
            <TitleBoard />
            <p role="status" className="text-center text-base font-semibold text-white">
              이전 게임으로 돌아가는 중이에요…
            </p>
          </ScreenLayout>
        );
      case "create":
        return (
          <CreateRoomScreen
            connected={connected}
            onBack={() => session.navigate("home")}
            onSubmit={session.createRoom}
          />
        );
      case "solo":
        return (
          <CreateRoomScreen
            solo
            connected={connected}
            onBack={() => session.navigate("home")}
            onSubmit={session.createRoom}
          />
        );
      case "join":
        return (
          <JoinRoomScreen connected={connected} onBack={() => session.navigate("home")} onSubmit={session.joinRoom} />
        );
      case "lobby":
        if (!state.room || !state.playerId) return home;
        return (
          <LobbyScreen
            room={state.room}
            myPlayerId={state.playerId}
            connected={connected}
            onReady={session.setReady}
            onLeave={session.leaveRoom}
            onStart={session.startGame}
          />
        );
      case "game":
        if (!state.game || !state.room || !state.playerId) return home;
        return (
          <GameScreen
            game={state.game}
            room={state.room}
            myPlayerId={state.playerId}
            clockOffset={state.clockOffset}
            connected={connected}
            roomClosed={state.roomClosed}
            closedNotice={state.notice}
            nicknames={state.nicknames}
            onLetter={session.submitLetter}
            onWord={session.submitWord}
            onRematch={session.dismissGame}
            onRestart={session.startGame}
            onLeave={session.leaveRoom}
            onHome={session.goHome}
          />
        );
      case "home":
        return home;
    }
  };

  return (
    <>
      <ConnectionBanner status={status} />
      {renderScreen()}
    </>
  );
}
