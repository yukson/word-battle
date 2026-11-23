// apps/web/src/lib/sessionStore.ts

/**
 * 재접속 정보 보관 (기획서 §5.2).
 * sessionStorage 는 탭마다 따로 있어서, 새로고침하면 남고 탭을 닫으면 사라진다.
 * 같은 브라우저에서 탭 두 개로 서로 다른 플레이어를 해도 섞이지 않는다.
 * 사생활 보호 모드 등에서 저장소를 쓸 수 없으면 조용히 건너뛴다 (재접속만 안 될 뿐 게임은 된다).
 */

const KEY = "word-battle:session";

export interface StoredSession {
  roomCode: string;
  playerId: string;
  reconnectToken: string;
}

function isStoredSession(value: unknown): value is StoredSession {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.roomCode === "string" &&
    typeof record.playerId === "string" &&
    typeof record.reconnectToken === "string"
  );
}

export function loadSession(): StoredSession | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isStoredSession(parsed)) return parsed;
    window.sessionStorage.removeItem(KEY);
    return null;
  } catch {
    return null;
  }
}

export function saveSession(session: StoredSession): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    // 저장할 수 없는 환경: 새로고침 후 재접속만 되지 않는다.
  }
}

export function clearSession(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // 무시
  }
}
