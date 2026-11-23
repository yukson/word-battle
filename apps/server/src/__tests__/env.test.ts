// apps/server/src/__tests__/env.test.ts

import { describe, expect, it } from "vitest";
import { loadConfig } from "../config/env";

describe("loadConfig", () => {
  it("아무 값도 없으면 기본값을 사용한다", () => {
    const config = loadConfig({});
    expect(config.port).toBe(3001);
    expect(config.nodeEnv).toBe("development");
    expect(config.clientOrigins).toEqual(["http://localhost:5173"]);
    expect(config.logLevel).toBe("info");
  });

  it("비어 있는 값(PORT=)은 기본값으로 취급한다 (임의 포트 0으로 해석되지 않는다)", () => {
    const config = loadConfig({ PORT: "", CLIENT_ORIGINS: "  " });
    expect(config.port).toBe(3001);
    expect(config.clientOrigins).toEqual(["http://localhost:5173"]);
  });

  it("PORT=0 은 명시적으로 지정한 경우에만 허용한다", () => {
    expect(loadConfig({ PORT: "0" }).port).toBe(0);
  });

  it("숫자가 아닌 PORT 는 오류를 던진다", () => {
    expect(() => loadConfig({ PORT: "abc" })).toThrow(/PORT/);
  });

  it("CLIENT_ORIGINS 는 쉼표로 구분하고 공백을 제거한다", () => {
    const config = loadConfig({
      CLIENT_ORIGINS: "http://localhost:5173, https://game.example.com",
    });
    expect(config.clientOrigins).toEqual(["http://localhost:5173", "https://game.example.com"]);
  });

  it("URL 형식이 아닌 Origin 은 오류를 던진다", () => {
    expect(() => loadConfig({ CLIENT_ORIGINS: "not-a-url" })).toThrow(/CLIENT_ORIGINS/);
  });

  it("허용되지 않은 LOG_LEVEL 은 오류를 던진다", () => {
    expect(() => loadConfig({ LOG_LEVEL: "loud" })).toThrow(/LOG_LEVEL/);
  });
});
