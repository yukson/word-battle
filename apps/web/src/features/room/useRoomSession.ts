// apps/web/src/features/room/useRoomSession.ts

import { useCallback, useEffect, useReducer, useRef } from "react";
import {
  ERROR_CODES,
  EVENTS,
  type CreateRoomPayload,
  type EmptyPayload,
  type GameView,
  type JoinRoomPayload,
  type RoomClosedPayload,
  type RoomClosedReason,
  type RoomEntryResult,
  type RoomSnapshot,
} from "@word-battle/shared";
import { request, type ClientResult } from "../../lib/request";
import { clearSession, loadSession, saveSession } from "../../lib/sessionStore";
import type { AppClientSocket } from "../../lib/socket";

export type Screen = "resuming" | "home" | "create" | "join" | "solo" | "lobby" | "game";
type MenuScreen = "home" | "create" | "join" | "solo";

export interface RoomSessionState {
  /** 방 밖에서 보고 있는 화면 */
  menu: MenuScreen;
  /** 새로고침 직후 이전 자리로 돌아가는 중인지 */
  resuming: boolean;
  /** 내 플레이어 ID (방에 있을 때만) */
  playerId: string | null;
  room: RoomSnapshot | null;
  game: GameView | null;
  /** 서버 시각 - 내 시각 (ms). 카운트다운을 서버 기준으로 맞추는 데 쓴다. */
  clockOffset: number;
  /** 최종 결과를 확인하고 대기실로 돌아간 게임 */
  dismissedGameId: string | null;
  /** 게임 결과를 보는 중에 방이 닫혔는지 (결과는 계속 보여 준다) */
  roomClosed: boolean;
  /** 메인 화면이나 결과 화면에 보여 줄 안내 */
  notice: string | null;
  /** 이 방에서 본 적 있는 플레이어 이름 (상대가 나간 뒤 결과 화면에서도 이름을 보여 주기 위해) */
  nicknames: Record<string, string>;
}

type Action =
  | { type: "navigate"; screen: MenuScreen }
  | { type: "entered"; playerId: string; room: RoomSnapshot }
  | { type: "resumed"; playerId: string; room: RoomSnapshot; game: GameView | null; receivedAt: number }
  | { type: "resumeFinished" }
  | { type: "roomState"; room: RoomSnapshot }
  | { type: "gameState"; game: GameView; clockOffset: number }
  | { type: "dismissGame" }
  | { type: "roomClosed"; notice: string }
  | { type: "exited"; notice: string | null };

const initialState: RoomSessionState = {
  menu: "home",
  resuming: false,
  playerId: null,
  room: null,
  game: null,
  clockOffset: 0,
  dismissedGameId: null,
  roomClosed: false,
  notice: null,
  nicknames: {},
};

function withNicknames(known: Record<string, string>, room: RoomSnapshot): Record<string, string> {
  const next = { ...known };
  for (const player of room.players) next[player.playerId] = player.nickname;
  return next;
}

const CLOSED_NOTICE: Record<RoomClosedReason, string> = {
  HOST_LEFT: "방장이 방을 나가서 방이 닫혔어요.",
  HOST_DISCONNECTED: "방장의 연결이 끊긴 뒤 30초 안에 돌아오지 않아 방이 닫혔어요.",
};

export const NOTICE_REPLACED = "다른 탭이나 기기에서 같은 자리로 접속해서 이 화면은 연결을 끊었어요.";

function reducer(state: RoomSessionState, action: Action): RoomSessionState {
  switch (action.type) {
    case "navigate":
      // 방에 있는 동안에는 나가기를 거치지 않고 다른 화면으로 가지 않는다.
      if (state.room) return state;
      return { ...state, menu: action.screen, notice: null };

    case "entered":
      return { ...initialState, playerId: action.playerId, room: action.room, nicknames: withNicknames({}, action.room) };

    case "resumed": {
      const game = action.game;
      return {
        ...initialState,
        playerId: action.playerId,
        room: action.room,
        nicknames: withNicknames({}, action.room),
        game,
        clockOffset: game ? game.serverNow - action.receivedAt : 0,
        // 이미 끝난 게임으로 돌아왔다면 결과 대신 대기실을 보여 준다.
        dismissedGameId: game?.phase === "FINISHED" && action.room.status !== "FINISHED" ? game.gameId : null,
      };
    }

    case "resumeFinished":
      return { ...state, resuming: false };

    case "roomState": {
      const current = state.room;
      // 다른 방의 상태이거나 이미 받은 것보다 오래된 상태는 무시한다.
      if (!current || state.roomClosed || current.roomCode !== action.room.roomCode) return state;
      if (action.room.version <= current.version) return state;
      return { ...state, room: action.room, nicknames: withNicknames(state.nicknames, action.room) };
    }

    case "gameState": {
      if (!state.room) return state;
      const current = state.game;
      // 같은 게임의 더 오래된 상태(늦게 도착한 응답 등)는 무시한다.
      if (current && current.gameId === action.game.gameId && action.game.serverNow < current.serverNow) {
        return state;
      }
      return { ...state, game: action.game, clockOffset: action.clockOffset };
    }

    case "dismissGame":
      return state.game ? { ...state, dismissedGameId: state.game.gameId } : state;

    case "roomClosed":
      // 게임이 끝나 결과를 보고 있다면(상대가 나가 이긴 경우) 결과 화면을 유지한다.
      if (state.game?.phase === "FINISHED") return { ...state, roomClosed: true, notice: action.notice };
      return { ...initialState, notice: action.notice };

    case "exited":
      return { ...initialState, notice: action.notice };
  }
}

/** 지금 보여 줄 화면 */
export function currentScreen(state: RoomSessionState): Screen {
  if (state.resuming) return "resuming";
  if (state.game && (state.room || state.roomClosed)) {
    const dismissed = state.game.phase === "FINISHED" && state.dismissedGameId === state.game.gameId;
    if (!dismissed || state.roomClosed) return "game";
  }
  if (state.room) return "lobby";
  return state.menu;
}

/** 화면 이동, 방·게임 요청, 새로고침 후 재접속을 관리한다. */
export function useRoomSession(socket: AppClientSocket) {
  // 저장된 재접속 정보가 있으면 처음부터 "돌아가는 중" 화면으로 시작한다 (메인 화면이 깜빡이지 않게).
  const [state, dispatch] = useReducer(reducer, initialState, (base) => ({
    ...base,
    resuming: loadSession() !== null,
  }));

  // 소켓 이벤트 핸들러와 요청에서 최신 값을 읽기 위한 참조
  const roomCodeRef = useRef<string | null>(null);
  const gameRef = useRef<GameView | null>(null);
  const resumingRef = useRef(false);

  useEffect(() => {
    roomCodeRef.current = state.roomClosed ? null : (state.room?.roomCode ?? null);
    gameRef.current = state.game;
  }, [state.room?.roomCode, state.roomClosed, state.game]);

  const receiveGame = useCallback((game: GameView): void => {
    dispatch({ type: "gameState", game, clockOffset: game.serverNow - Date.now() });
  }, []);

  /** 저장된 재접속 정보로 이전 자리에 돌아간다. 연결될 때마다(처음·재연결) 시도한다. */
  const tryResume = useCallback(async (): Promise<void> => {
    const stored = loadSession();
    if (!stored || resumingRef.current) {
      dispatch({ type: "resumeFinished" });
      return;
    }
    resumingRef.current = true;
    try {
      const result = await request(socket, EVENTS.SESSION_RESUME, stored);
      if (result.ok) {
        dispatch({ type: "resumed", ...result.data, receivedAt: Date.now() });
        return;
      }
      if (result.error.code === "NETWORK_ERROR") {
        // 응답을 못 받았을 뿐이므로 정보는 남겨 두고 다음 연결 때 다시 시도한다.
        dispatch({ type: "resumeFinished" });
        return;
      }
      clearSession();
      dispatch({
        type: "exited",
        notice: `이전 방으로 돌아가지 못했어요. ${result.error.message}`,
      });
    } finally {
      resumingRef.current = false;
    }
  }, [socket]);

  useEffect(() => {
    const onRoomState = (room: RoomSnapshot): void => dispatch({ type: "roomState", room });
    const onGameState = (game: GameView): void => receiveGame(game);

    const onRoomClosed = (payload: RoomClosedPayload): void => {
      if (payload.roomCode === roomCodeRef.current) {
        clearSession();
        dispatch({ type: "roomClosed", notice: CLOSED_NOTICE[payload.reason] });
      }
    };

    // 같은 자리로 다른 탭이 들어와 이 탭이 밀려났다. 이 탭은 다시 붙지 않도록 정보를 지운다.
    const onReplaced = (): void => {
      clearSession();
      dispatch({ type: "exited", notice: NOTICE_REPLACED });
    };

    const onConnect = (): void => {
      void tryResume();
    };

    socket.on(EVENTS.ROOM_STATE, onRoomState);
    socket.on(EVENTS.GAME_STATE, onGameState);
    socket.on(EVENTS.ROOM_CLOSED, onRoomClosed);
    socket.on(EVENTS.SESSION_REPLACED, onReplaced);
    socket.on("connect", onConnect);
    if (socket.connected) void tryResume();

    return () => {
      socket.off(EVENTS.ROOM_STATE, onRoomState);
      socket.off(EVENTS.GAME_STATE, onGameState);
      socket.off(EVENTS.ROOM_CLOSED, onRoomClosed);
      socket.off(EVENTS.SESSION_REPLACED, onReplaced);
      socket.off("connect", onConnect);
    };
  }, [socket, receiveGame, tryResume]);

  const navigate = useCallback((screen: MenuScreen): void => {
    dispatch({ type: "navigate", screen });
  }, []);

  const enter = useCallback((entry: RoomEntryResult): void => {
    saveSession({ roomCode: entry.room.roomCode, playerId: entry.playerId, reconnectToken: entry.reconnectToken });
    dispatch({ type: "entered", playerId: entry.playerId, room: entry.room });
  }, []);

  const startGame = useCallback(async (): Promise<ClientResult<GameView>> => {
    const result = await request(socket, EVENTS.GAME_START, {});
    if (result.ok) receiveGame(result.data);
    return result;
  }, [socket, receiveGame]);

  const createRoom = useCallback(
    async (payload: CreateRoomPayload): Promise<ClientResult<RoomEntryResult>> => {
      const result = await request(socket, EVENTS.ROOM_CREATE, payload);
      if (!result.ok) return result;
      enter(result.data);
      // 혼자 연습하기는 기다릴 상대가 없으니 바로 시작한다.
      // 시작에 실패해도 방에는 들어와 있으므로 대기실의 시작 버튼으로 다시 시도할 수 있다.
      if (result.data.room.botDifficulty !== null) await startGame();
      return result;
    },
    [socket, enter, startGame],
  );

  const joinRoom = useCallback(
    async (payload: JoinRoomPayload): Promise<ClientResult<RoomEntryResult>> => {
      const result = await request(socket, EVENTS.ROOM_JOIN, payload);
      if (result.ok) enter(result.data);
      return result;
    },
    [socket, enter],
  );

  const setReady = useCallback(
    async (ready: boolean): Promise<ClientResult<RoomSnapshot>> => {
      const result = await request(socket, EVENTS.PLAYER_READY, { ready });
      if (result.ok) dispatch({ type: "roomState", room: result.data });
      return result;
    },
    [socket],
  );

  const leaveRoom = useCallback(async (): Promise<ClientResult<EmptyPayload>> => {
    const result = await request(socket, EVENTS.ROOM_LEAVE, {});
    // 서버에 이미 방이 없다면(NOT_IN_ROOM) 화면도 방에서 나온 상태로 맞춘다.
    if (result.ok || result.error.code === ERROR_CODES.NOT_IN_ROOM) {
      clearSession();
      dispatch({ type: "exited", notice: null });
    }
    return result;
  }, [socket]);

  const submitLetter = useCallback(
    async (letter: string): Promise<ClientResult<GameView>> => {
      const game = gameRef.current;
      if (!game) return { ok: false, error: { code: "NOT_ALLOWED", message: "진행 중인 게임이 없어요." } };
      const result = await request(socket, EVENTS.LETTER_SUBMIT, {
        gameId: game.gameId,
        roundId: game.roundId,
        letter,
      });
      if (result.ok) receiveGame(result.data);
      return result;
    },
    [socket, receiveGame],
  );

  const submitWord = useCallback(
    async (word: string): Promise<ClientResult<GameView>> => {
      const game = gameRef.current;
      if (!game) return { ok: false, error: { code: "NOT_ALLOWED", message: "진행 중인 게임이 없어요." } };
      const result = await request(socket, EVENTS.WORD_SUBMIT, {
        gameId: game.gameId,
        roundId: game.roundId,
        word,
      });
      if (result.ok) receiveGame(result.data);
      return result;
    },
    [socket, receiveGame],
  );

  const dismissGame = useCallback((): void => dispatch({ type: "dismissGame" }), []);
  const goHome = useCallback((): void => {
    clearSession();
    dispatch({ type: "exited", notice: null });
  }, []);

  return {
    state,
    screen: currentScreen(state),
    navigate,
    createRoom,
    joinRoom,
    setReady,
    leaveRoom,
    startGame,
    submitLetter,
    submitWord,
    dismissGame,
    goHome,
  };
}
