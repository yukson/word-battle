// apps/web/src/features/game/LetterPhase.tsx

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  LETTER_PHASE_MS,
  lettersFor,
  normalizeLetter,
  type GameMode,
  type GameView,
} from "@word-battle/shared";
import { ManuscriptCell } from "../../components/ManuscriptCell";
import { Panel } from "../../components/Panel";
import type { ClientResult } from "../../lib/request";
import { CountdownBar } from "./CountdownBar";
import { LETTER_KIND, ROLE_LABEL, roleDescription } from "./labels";

interface Props {
  game: GameView;
  mode: GameMode;
  remainingMs: number;
  connected: boolean;
  onSubmit: (letter: string) => Promise<ClientResult<GameView>>;
}

/** 마우스·트랙패드 기기에서만 키보드 입력 칸에 자동으로 초점을 준다 (모바일 키보드가 버튼을 가리지 않게). */
function prefersKeyboard(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;
}

/** 글자 선택 3초: 버튼으로 고르거나 키보드로 입력한다. 상대 글자는 공개 전까지 보이지 않는다. */
export function LetterPhase({ game, mode, remainingMs, connected, onSubmit }: Props) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const myLetter = game.myLetter;
  const iAmFront = game.myRole === "FRONT";
  const timeUp = remainingMs <= 0;
  const locked = myLetter !== null || pending || timeUp || !connected;

  // 새 라운드(또는 다시 고르기)가 시작되면 오류를 지우고 키보드 입력 칸에 초점을 준다.
  useEffect(() => {
    setError(null);
  }, [game.roundId, game.letterRestart]);

  // 연결이 끊겼다 돌아와 다시 고를 수 있게 되었을 때도 초점을 다시 준다.
  const canChoose = myLetter === null && !timeUp && connected && !game.paused;
  useEffect(() => {
    if (canChoose && prefersKeyboard()) inputRef.current?.focus({ preventScroll: true });
  }, [game.roundId, game.letterRestart, canChoose]);

  const submit = async (letter: string): Promise<void> => {
    if (locked) return;
    setPending(true);
    setError(null);
    try {
      const result = await onSubmit(letter);
      if (!result.ok) setError(result.error.message);
    } finally {
      setPending(false);
    }
  };

  const handleTyping = (event: ChangeEvent<HTMLInputElement>): void => {
    const chars = Array.from(event.target.value);
    const last = chars[chars.length - 1];
    if (!last) return;
    const letter = normalizeLetter(mode, last);
    if (!letter) {
      setError(`${LETTER_KIND[mode]} 한 글자만 입력할 수 있어요.`);
      return;
    }
    void submit(letter);
  };

  // 앞 칸·뒤 칸: 내 칸에는 내 글자, 상대 칸에는 물음표만 보인다.
  const mySlot = (
    <ManuscriptCell tone={myLetter ? "warn" : "empty"} className="size-20 text-5xl font-black">
      {myLetter ?? ""}
    </ManuscriptCell>
  );
  const opponentSlot = (
    <ManuscriptCell
      tone={game.opponentLetterSubmitted ? "paper" : "empty"}
      className="size-20 text-4xl font-black"
    >
      <span aria-hidden="true">?</span>
    </ManuscriptCell>
  );

  return (
    <Panel className="flex flex-col gap-5">
      <div>
        <h2 className="text-xl font-black">{ROLE_LABEL[game.myRole]}를 골라 주세요</h2>
        <p className="mt-1 text-sm text-ink/75">{roleDescription(mode, game.myRole)}</p>
        {game.letterRestart && (
          <p role="status" className="mt-2 rounded-md bg-signal-soft px-3 py-2 text-sm font-semibold">
            고른 두 글자로 만들 수 있는 단어가 없어서 다시 골라요.
          </p>
        )}
      </div>

      <div className="flex items-start justify-center gap-4" aria-hidden="true">
        <div className="flex flex-col items-center gap-1.5">
          {iAmFront ? mySlot : opponentSlot}
          <span className="text-xs font-bold text-ink/70">앞 글자</span>
        </div>
        <span className="mt-7 text-2xl font-black text-ink/40">…</span>
        <div className="flex flex-col items-center gap-1.5">
          {iAmFront ? opponentSlot : mySlot}
          <span className="text-xs font-bold text-ink/70">뒤 글자</span>
        </div>
      </div>

      <CountdownBar remainingMs={remainingMs} totalMs={LETTER_PHASE_MS} label="글자 고르는 시간" />

      <p role="status" className="text-center text-sm font-semibold">
        {myLetter
          ? "글자를 골랐어요. 3초가 지나면 두 글자가 함께 공개돼요."
          : "시간 안에 고르지 않으면 서버가 무작위로 정해요."}
        <span className="block font-normal text-ink/70">
          {game.opponentLetterSubmitted ? "상대가 글자를 골랐어요." : "상대가 고르는 중이에요."}
        </span>
      </p>

      {myLetter === null && (
        <>
          <div
            role="group"
            aria-label={`${LETTER_KIND[mode]} 고르기`}
            className="grid grid-cols-7 gap-1.5"
          >
            {lettersFor(mode).map((letter) => (
              <button
                key={letter}
                type="button"
                disabled={locked}
                onClick={() => void submit(letter)}
                className="aspect-square rounded-[4px] border-2 border-ink bg-white text-lg font-black shadow-[0_3px_0_var(--color-ink)] active:translate-y-0.5 active:shadow-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-cobalt disabled:cursor-not-allowed disabled:border-ink/30 disabled:text-ink/30 disabled:shadow-none"
              >
                {letter}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-3 text-sm font-bold">
            <span className="shrink-0">키보드로 입력</span>
            <input
              ref={inputRef}
              value=""
              onChange={handleTyping}
              disabled={locked}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize={mode === "EN" ? "characters" : "off"}
              spellCheck={false}
              aria-describedby="letter-error"
              placeholder={mode === "EN" ? "A~Z" : mode === "KO_CONSONANT" ? "ㄱ~ㅎ" : "ㅏ~ㅣ"}
              className="w-full rounded-md border-2 border-ink bg-white px-3 py-2 text-center text-lg font-black focus:outline-3 focus:outline-offset-2 focus:outline-cobalt disabled:border-ink/30"
            />
          </label>
        </>
      )}

      {error && (
        <p id="letter-error" role="alert" className="text-center text-sm font-semibold text-danger">
          {error}
        </p>
      )}
    </Panel>
  );
}
