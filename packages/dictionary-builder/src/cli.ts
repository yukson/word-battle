// packages/dictionary-builder/src/cli.ts

import { existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { applyBundledFrequencyRanks } from "./frequency";
import { urimalsaemBatch } from "./sources/urimalsaem";
import { wordNetBatch } from "./sources/wordnet";
import type { WordBatch } from "./types";
import { writeDictionary } from "./writeDictionary";

const require = createRequire(import.meta.url);
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const DEFAULT_OUT = resolve(REPO_ROOT, "apps/server/data/dict.sqlite");

const USAGE = `사용법: npm run build:dict -- [--urimalsaem <폴더>] [--out <경로>]

  --urimalsaem  우리말샘 '전체 내려받기'(JSON) 압축을 푼 폴더. 없으면 한국어 없이 영어만 만든다.
  --out         만들 사전 파일 경로 (기본: apps/server/data/dict.sqlite)

예) npm run build:dict -- --urimalsaem "C:\\Users\\me\\Downloads\\전체 내려받기_우리말샘_json_20261104"`;

function main(): void {
  const { values } = parseArgs({
    options: {
      urimalsaem: { type: "string" },
      out: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });

  if (values.help) {
    console.log(USAGE);
    return;
  }

  const outPath = resolve(values.out ?? DEFAULT_OUT);
  mkdirSync(dirname(outPath), { recursive: true });

  const wordnet = require("wordnet-db") as { path: string; version: string };
  const batches: WordBatch[] = [wordNetBatch(wordnet.path, `WordNet ${wordnet.version}`)];

  if (values.urimalsaem) {
    const dir = resolve(values.urimalsaem);
    if (!existsSync(dir) || !statSync(dir).isDirectory()) {
      throw new Error(`우리말샘 폴더를 찾을 수 없습니다: ${dir}`);
    }
    let fileIndex = 0;
    batches.push(
      urimalsaemBatch(dir, (file, result) => {
        fileIndex += 1;
        console.log(`  우리말샘 ${fileIndex}: ${basename(file)} — 항목 ${result.total}개 중 ${result.words.length}개 사용`);
      }),
    );
  } else {
    console.log("--urimalsaem 을 지정하지 않아 한국어 없이 만듭니다. (개발 모드에서는 한국어에 임시 목록을 씁니다)");
  }

  // 중간에 실패해도 기존 사전 파일이 망가지지 않도록 임시 파일에 만든 뒤 바꿔치기한다.
  const tempPath = `${outPath}.building`;
  rmSync(tempPath, { force: true });

  const startedAt = Date.now();
  try {
    const stats = writeDictionary(tempPath, batches, new Date());
    const frequencyStats = applyBundledFrequencyRanks(tempPath);
    rmSync(outPath, { force: true });
    renameSync(tempPath, outPath);

    console.log(`사전 파일을 만들었습니다: ${outPath} (${((Date.now() - startedAt) / 1000).toFixed(1)}초)`);
    for (const stat of stats) {
      console.log(
        `  [${stat.language}] ${stat.source}: 읽음 ${stat.read}, 저장 ${stat.inserted}, ` +
          `형식 제외 ${stat.skippedInvalid}, 한 글자 제외 ${stat.skippedTooShort}, 중복 ${stat.duplicates}`,
      );
    }
    for (const stat of frequencyStats) {
      console.log(`  [${stat.language}] 사용 빈도 순위: 목록 ${stat.listed}개 중 사전 단어 ${stat.matched}개에 적용`);
    }
  } catch (err) {
    if (existsSync(tempPath)) rmSync(tempPath, { force: true });
    throw err;
  }
}

try {
  main();
} catch (err) {
  console.error("사전 파일을 만들지 못했습니다:", err instanceof Error ? err.message : err);
  process.exit(1);
}
