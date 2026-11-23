// apps/web/src/features/game/WordPhase.tsx

import { useEffect, useRef, useState, type FormEvent } from "react";
import { WORD_PHASE_MS, type GameMode, type GameView } from "@word-battle/shared";
import { Button } from "../../components/Button";
import { ManuscriptCell } from "../../components/ManuscriptCell";
import { Panel } from "../../components/Panel";
import type { ClientResult } from "../../lib/request";
import { CountdownBar } from "./CountdownBar";
import { wordRule } from "./labels";

interface Props {
  game: GameView;
  mode: GameMode;
  remainingMs: number;
  connected: boolean;
  onSubmit: (word: string) => Promise<ClientResult<GameView>>;
}

const WARN_BELOW_MS = 5_000;

/** 단어 대결 30초: 공개된 두 글자를 보고 조건에 맞는 단어를 먼저 제출한다. */
export function WordPhase({ game, mode, remainingMs, connected, onSubmit }: Props) {
  const [word, setWord] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const letters = game.letters;
  const timeUp = remainingMs <= 0;

  // 새 라운드가 시작되면 입력과 오류를 비운다.
  useEffect(() => {
    setWord("");
    setError(null);
  }, [game.roundId]);

  // 단어 입력이 시작되거나, 연결이 끊겼다 돌아와 입력 칸이 다시 열리면 바로 칠 수 있게 초점을 준다.
  // (입력 칸이 막혀 있는 동안에는 초점을 줄 수 없으므로 열린 뒤에 다시 준다.)
  const inputOpen = !timeUp && connected && !game.paused;
  useEffect(() => {
    if (inputOpen) inputRef.current?.focus({ preventScroll: true });
  }, [game.roundId, inputOpen]);

  if (!letters) return null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (pending || timeUp) return;
    if (word.trim().length === 0) {
      setError("단어를 입력해 주세요.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await onSubmit(word);
      if (!result.ok) {
        setError(result.error.message);
        inputRef.current?.select();
      }
    } finally {
      setPending(false);
    }
  };

  const randomNote = (wasRandom: boolean) =>
    wasRandom ? <span className="text-xs font-bold text-ink/70">무작위</span> : <span className="text-xs">&nbsp;</span>;

  return (
    <Panel className="flex flex-col gap-5">
      <div
        className="flex items-start justify-center gap-4"
        aria-label={`앞 글자 ${letters.front}, 뒤 글자 ${letters.back}`}
        role="img"
      >
        <div className="flex flex-col items-center gap-1.5">
          <ManuscriptCell flipInDelayMs={0} className="size-20 text-5xl font-black">
            {letters.front}
          </ManuscriptCell>
          {randomNote(letters.frontWasRandom)}
        </div>
        <span aria-hidden="true" className="mt-7 text-2xl font-black text-ink/40">
          …
        </span>
        <div className="flex flex-col items-center gap-1.5">
          <ManuscriptCell flipInDelayMs={140} className="size-20 text-5xl font-black">
            {letters.back}
          </ManuscriptCell>
          {randomNote(letters.backWasRandom)}
        </div>
      </div>

      <p className="text-center text-sm font-semibold">{wordRule(mode, letters.front, letters.back)}</p>

      {/* 힌트가 없을 때도 알림 영역은 남겨 두어 화면 읽기 프로그램이 나타나는 순간을 읽어 준다. */}
      <div aria-live="polite" className={game.hintWord ? "text-center" : "sr-only"}>
        {game.hintWord && (
          <p className="hint-in text-2xl font-black tracking-wide text-ink/25">
            <span className="sr-only">힌트: </span>
            {game.hintWord}
          </p>
        )}
      </div>

      <CountdownBar
        remainingMs={remainingMs}
        totalMs={WORD_PHASE_MS}
        warnBelowMs={WARN_BELOW_MS}
        label="단어를 내는 시간"
      />

      <form noValidate onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-3">
        <label htmlFor="word-input" className="sr-only">
          단어
        </label>
        <input
          id="word-input"
          ref={inputRef}
          value={word}
          onChange={(event) => {
            setWord(event.target.value);
            if (error) setError(null);
          }}
          disabled={timeUp || !connected}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize={mode === "EN" ? "characters" : "off"}
          spellCheck={false}
          enterKeyHint="send"
          aria-invalid={error ? true : undefined}
          aria-describedby="word-feedback"
          placeholder="단어 입력"
          className="w-full rounded-md border-2 border-ink bg-white px-4 py-3.5 text-center text-2xl font-black tracking-wide placeholder:text-lg placeholder:font-semibold placeholder:tracking-normal placeholder:text-ink/35 focus:outline-3 focus:outline-offset-2 focus:outline-cobalt aria-invalid:border-danger"
        />
        <Button type="submit" disabled={pending || timeUp || !connected}>
          {pending ? "확인하는 중…" : "제출"}
        </Button>
      </form>

      <div id="word-feedback" className="flex flex-col gap-1 text-center text-sm">
        {error && (
          <p role="alert" className="font-semibold text-danger">
            {error} 다시 낼 수 있어요.
          </p>
        )}
        <p role="status" className="text-ink/70">
          {game.opponentAttempts > 0
            ? `상대방이 ${game.opponentAttempts}번 제출했어요.`
            : "상대방은 아직 제출하지 않았어요."}
        </p>
      </div>
    </Panel>
  );
}
