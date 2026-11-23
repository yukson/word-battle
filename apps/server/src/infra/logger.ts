// apps/server/src/infra/logger.ts

import { createRequire } from "node:module";
import pino, { type Logger } from "pino";
import type { AppConfig } from "../config/env";

export type { Logger };

const require = createRequire(import.meta.url);

function canUsePrettyTransport(): boolean {
  try {
    require.resolve("pino-pretty");
    return true;
  } catch {
    return false;
  }
}

/**
 * 개발 환경에서는 pino-pretty(설치된 경우)로 읽기 쉽게 출력하고,
 * 그 외에는 JSON 로그를 출력한다.
 */
export function createLogger(config: Pick<AppConfig, "nodeEnv" | "logLevel">): Logger {
  const pretty = config.nodeEnv === "development" && canUsePrettyTransport();

  return pino({
    level: config.logLevel,
    transport: pretty
      ? {
          target: "pino-pretty",
          options: { colorize: true, translateTime: "SYS:HH:MM:ss" },
        }
      : undefined,
  });
}
