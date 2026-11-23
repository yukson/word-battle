// packages/dictionary-builder/src/rankCli.ts

import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { applyBundledFrequencyRanks } from "./frequency";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const DEFAULT_PATH = resolve(REPO_ROOT, "apps/server/data/dict.sqlite");

const USAGE = `사용법: npm run rank:dict -- [--dict <경로>]

이미 만든 사전 파일에 단어 사용 빈도 순위만 추가·갱신한다 (우리말샘 원본 없이 실행 가능).
  --dict  사전 파일 경로 (기본: apps/server/data/dict.sqlite)`;

function main(): void {
  const { values } = parseArgs({
    options: {
      dict: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return;
  }

  const dictPath = resolve(values.dict ?? DEFAULT_PATH);
  if (!existsSync(dictPath)) throw new Error(`사전 파일을 찾을 수 없습니다: ${dictPath}`);

  for (const stat of applyBundledFrequencyRanks(dictPath)) {
    console.log(`[${stat.language}] 사용 빈도 순위: 목록 ${stat.listed}개 중 사전 단어 ${stat.matched}개에 적용`);
  }
  console.log(`사전 파일을 갱신했습니다: ${dictPath}`);
}

try {
  main();
} catch (err) {
  console.error("빈도 순위를 적용하지 못했습니다:", err instanceof Error ? err.message : err);
  process.exit(1);
}
