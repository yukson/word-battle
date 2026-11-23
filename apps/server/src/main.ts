// apps/server/src/main.ts

import "dotenv/config";
import { createGameServer } from "./app";
import { loadConfig, type AppConfig } from "./config/env";
import { createLogger } from "./infra/logger";

const SHUTDOWN_TIMEOUT_MS = 10_000;

function bootstrapConfig(): AppConfig {
  try {
    return loadConfig();
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

async function main(): Promise<void> {
  const config = bootstrapConfig();
  const log = createLogger(config);

  let server: ReturnType<typeof createGameServer>;
  try {
    server = createGameServer(config, log);
  } catch (err) {
    // 사전 파일 누락 등 시작 준비 단계의 문제는 원인을 한 줄로 알리고 종료한다.
    log.fatal({ err }, err instanceof Error ? err.message : "서버를 준비하지 못했습니다.");
    process.exit(1);
  }

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info({ signal }, "서버를 종료합니다.");

    // 정상 종료가 지연되면 강제 종료한다.
    const forceExit = setTimeout(() => {
      log.error("종료 대기 시간이 초과되어 강제 종료합니다.");
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExit.unref();

    try {
      await server.stop();
      process.exit(0);
    } catch (err) {
      log.error({ err }, "서버 종료 중 오류");
      process.exit(1);
    }
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("unhandledRejection", (reason) => {
    log.error({ err: reason }, "처리되지 않은 Promise 거부");
  });
  process.on("uncaughtException", (err) => {
    log.fatal({ err }, "처리되지 않은 예외로 종료합니다.");
    process.exit(1);
  });

  try {
    const port = await server.start();
    log.info({ port, clientOrigins: config.clientOrigins }, "서버가 시작되었습니다.");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "EADDRINUSE") {
      log.fatal({ port: config.port }, "포트가 이미 사용 중입니다. PORT 환경변수를 바꾸거나 기존 프로세스를 종료하세요.");
    } else {
      log.fatal({ err }, "서버 시작에 실패했습니다.");
    }
    process.exit(1);
  }
}

void main();
