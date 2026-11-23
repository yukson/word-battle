// apps/web/src/lib/env.ts

const DEV_SERVER_URL = "http://localhost:3001";

export type ServerUrlResult =
  | { ok: true; url: string }
  | { ok: false; message: string };

/**
 * 게임 서버 주소를 정한다.
 * - VITE_SERVER_URL 이 있으면 그 주소 (화면과 서버를 따로 배포할 때)
 * - 없으면 개발 중에는 localhost:3001, 배포된 화면에서는 지금 열린 페이지와 같은 주소
 *   (서버가 화면을 함께 제공하는 한 주소 배포)
 */
export function resolveServerUrl(
  raw: string | undefined = import.meta.env.VITE_SERVER_URL,
  isDev: boolean = import.meta.env.DEV,
  pageOrigin: string = typeof window === "undefined" ? DEV_SERVER_URL : window.location.origin,
): ServerUrlResult {
  const configured = raw?.trim() ?? "";
  const value = configured.length > 0 ? configured : isDev ? DEV_SERVER_URL : pageOrigin;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, message: `VITE_SERVER_URL은 http(s) 주소여야 합니다: ${value}` };
    }
    return { ok: true, url: parsed.origin };
  } catch {
    return { ok: false, message: `VITE_SERVER_URL 값이 올바른 URL이 아닙니다: ${value}` };
  }
}
