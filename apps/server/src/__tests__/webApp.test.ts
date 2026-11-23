// apps/server/src/__tests__/webApp.test.ts

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGameServer, type GameServer } from "../app";
import { loadConfig } from "../config/env";
import { InMemoryDictionary } from "../infra/dictionary/InMemoryDictionary";
import { createLogger } from "../infra/logger";

let dir: string;
let server: GameServer;
let baseUrl = "";

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "web-dist-"));
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>단어 순발력 배틀</title>");
  writeFileSync(join(dir, "assets", "app-abc123.js"), "console.log('hi')");

  const config = loadConfig({ NODE_ENV: "test", PORT: "0", LOG_LEVEL: "silent", WEB_DIST_PATH: dir });
  server = createGameServer(config, createLogger(config), {
    dictionary: new InMemoryDictionary({ en: ["BOOK"], ko: ["김밥"] }),
  });
  baseUrl = `http://localhost:${await server.start()}`;
});

afterAll(async () => {
  await server.stop();
  rmSync(dir, { recursive: true, force: true });
});

describe("웹 화면 함께 제공", () => {
  it("첫 화면은 index.html 을 매번 새로 받게 한다", async () => {
    const res = await fetch(`${baseUrl}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("단어 순발력 배틀");
    expect(res.headers.get("cache-control")).toBe("no-cache");
  });

  it("해시가 붙은 정적 파일은 오래 캐시한다", async () => {
    const res = await fetch(`${baseUrl}/assets/app-abc123.js`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("immutable");
  });

  it("다른 화면 주소로 들어온 페이지 요청도 index.html 을 돌려준다", async () => {
    const res = await fetch(`${baseUrl}/room/ABC123`, { headers: { accept: "text/html" } });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("단어 순발력 배틀");
  });

  it("페이지 요청이 아닌 없는 경로는 여전히 404, 헬스체크는 그대로 동작한다", async () => {
    expect((await fetch(`${baseUrl}/nope`, { headers: { accept: "application/json" } })).status).toBe(404);
    expect((await fetch(`${baseUrl}/health`)).status).toBe(200);
  });
});
