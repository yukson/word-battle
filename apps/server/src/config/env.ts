// apps/server/src/config/env.ts

import { resolve } from "node:path";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(0).max(65535).default(3001),
  CLIENT_ORIGINS: z.string().default("http://localhost:5173"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  /** 사전 파일 경로. 상대 경로는 서버를 실행한 폴더(apps/server) 기준이다. */
  DICTIONARY_PATH: z.string().default("data/dict.sqlite"),
  /** 빌드된 웹 화면 폴더. 있으면 서버가 화면도 함께 제공한다 (주소 하나로 배포). */
  WEB_DIST_PATH: z.string().default("../web/dist"),
});

export interface AppConfig {
  nodeEnv: "development" | "test" | "production";
  port: number;
  /** CORS 허용 Origin 목록 */
  clientOrigins: string[];
  logLevel: "fatal" | "error" | "warn" | "info" | "debug" | "trace" | "silent";
  /** 사전 파일의 절대 경로 */
  dictionaryPath: string;
  /** 빌드된 웹 화면 폴더의 절대 경로 */
  webDistPath: string;
}

/**
 * 값이 비어 있는 환경변수(예: `PORT=`)는 "설정하지 않음"으로 취급한다.
 * 그대로 두면 PORT=""가 0(임의 포트)으로 해석되기 때문이다.
 */
function dropEmptyValues(env: NodeJS.ProcessEnv): Record<string, string> {
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined && value.trim() !== "") {
      cleaned[key] = value.trim();
    }
  }
  return cleaned;
}

/**
 * 환경변수를 검증해 설정 객체로 변환한다.
 * 잘못된 값이면 어떤 항목이 문제인지 알려주는 Error를 던진다.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(dropEmptyValues(env));
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    throw new Error(`환경변수 설정이 올바르지 않습니다 -> ${details}`);
  }

  const clientOrigins = parsed.data.CLIENT_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (clientOrigins.length === 0) {
    throw new Error("환경변수 설정이 올바르지 않습니다 -> CLIENT_ORIGINS: 최소 1개의 Origin이 필요합니다.");
  }

  for (const origin of clientOrigins) {
    try {
      new URL(origin);
    } catch {
      throw new Error(`환경변수 설정이 올바르지 않습니다 -> CLIENT_ORIGINS: URL 형식이 아닙니다 (${origin})`);
    }
  }

  return {
    nodeEnv: parsed.data.NODE_ENV,
    port: parsed.data.PORT,
    clientOrigins,
    logLevel: parsed.data.LOG_LEVEL,
    dictionaryPath: resolve(parsed.data.DICTIONARY_PATH),
    webDistPath: resolve(parsed.data.WEB_DIST_PATH),
  };
}
