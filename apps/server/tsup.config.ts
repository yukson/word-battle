// apps/server/tsup.config.ts

import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/main.ts"],
  format: ["esm"],
  target: "node20",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  // workspace 패키지는 TS 소스 그대로 노출되므로 번들에 포함한다.
  noExternal: ["@word-battle/shared"],
  // node:sqlite 는 "node:" 접두사가 있어야만 불러올 수 있으므로 접두사를 지우지 않는다.
  removeNodeProtocol: false,
});
