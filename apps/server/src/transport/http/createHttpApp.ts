// apps/server/src/transport/http/createHttpApp.ts

import { existsSync } from "node:fs";
import { join } from "node:path";
import cors from "cors";
import express, {
  type ErrorRequestHandler,
  type Express,
  type RequestHandler,
} from "express";
import { ERROR_CODES, fail } from "@word-battle/shared";
import type { AppConfig } from "../../config/env";
import type { Logger } from "../../infra/logger";

/** Express 앱 생성: 헬스체크, 404, 공통 오류 처리 */
export function createHttpApp(config: AppConfig, log: Logger): Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(cors({ origin: config.clientOrigins }));
  app.use(express.json({ limit: "10kb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", time: Date.now() });
  });

  serveWebApp(app, config, log);

  const notFound: RequestHandler = (req, res) => {
    res
      .status(404)
      .json(fail(ERROR_CODES.NOT_FOUND, `요청한 경로를 찾을 수 없습니다: ${req.method} ${req.path}`));
  };
  app.use(notFound);

  const errorHandler: ErrorRequestHandler = (err: unknown, req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    // body-parser 등이 던지는 4xx 오류(잘못된 JSON, 용량 초과 등)는 400번대로 응답한다.
    const status = getClientErrorStatus(err);
    if (status !== null) {
      res.status(status).json(fail(ERROR_CODES.INVALID_PAYLOAD, "잘못된 요청입니다."));
      return;
    }

    log.error({ err, method: req.method, path: req.path }, "HTTP 요청 처리 중 오류");
    res
      .status(500)
      .json(fail(ERROR_CODES.INTERNAL_ERROR, "서버 내부 오류가 발생했습니다."));
  };
  app.use(errorHandler);

  return app;
}

/**
 * 빌드된 웹 화면이 있으면 같은 서버에서 제공한다.
 * - 해시가 붙은 정적 파일(assets/)은 오래 캐시하고, index.html 은 매번 새로 받게 한다.
 * - 화면 주소로 들어온 페이지 요청(Accept: text/html)은 index.html 로 돌려준다.
 */
function serveWebApp(app: Express, config: AppConfig, log: Logger): void {
  const indexPath = join(config.webDistPath, "index.html");
  if (!existsSync(indexPath)) {
    log.info({ webDistPath: config.webDistPath }, "빌드된 웹 화면이 없어 API 서버로만 실행합니다.");
    return;
  }

  app.use(
    express.static(config.webDistPath, {
      index: "index.html",
      setHeaders: (res, filePath) => {
        const cache = filePath.includes(`${join("assets", "")}`)
          ? "public, max-age=31536000, immutable"
          : "no-cache";
        res.setHeader("Cache-Control", cache);
      },
    }),
  );

  const spaFallback: RequestHandler = (req, res, next) => {
    const wantsPage = req.method === "GET" && (req.headers.accept ?? "").includes("text/html");
    if (!wantsPage || req.path.startsWith("/socket.io")) {
      next();
      return;
    }
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(indexPath, (err) => {
      if (err) next(err);
    });
  };
  app.use(spaFallback);

  log.info({ webDistPath: config.webDistPath }, "웹 화면을 함께 제공합니다.");
}

function getClientErrorStatus(err: unknown): number | null {
  if (typeof err === "object" && err !== null && "status" in err) {
    const status = (err as { status: unknown }).status;
    if (typeof status === "number" && status >= 400 && status < 500) {
      return status;
    }
  }
  return null;
}
