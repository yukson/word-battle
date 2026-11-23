// apps/web/src/features/room/CreateRoomScreen.tsx

import { useState, type FormEvent } from "react";
import {
  BOT_DIFFICULTIES,
  GAME_MODES,
  TARGET_SCORE_DEFAULT,
  TARGET_SCORE_MAX,
  TARGET_SCORE_MIN,
  createRoomSchema,
  type BotDifficulty,
  type CreateRoomPayload,
  type GameMode,
  type RoomEntryResult,
} from "@word-battle/shared";
import { Button } from "../../components/Button";
import { ManuscriptCell } from "../../components/ManuscriptCell";
import { Panel } from "../../components/Panel";
import { ScreenLayout } from "../../components/ScreenLayout";
import { TextField } from "../../components/TextField";
import type { ClientResult } from "../../lib/request";
import { formatRecord, readSoloRecord } from "../../lib/soloRecords";
import { DIFFICULTY_INFO } from "./difficulties";
import { issuesToFormErrors, serverErrorToFormErrors, type FormErrors } from "./formErrors";
import { MODE_INFO } from "./modes";

interface Props {
  /** 혼자 연습하기: AI 난이도를 고르고, 만들면 바로 게임을 시작한다. */
  solo?: boolean;
  connected: boolean;
  onBack: () => void;
  onSubmit: (payload: CreateRoomPayload) => Promise<ClientResult<RoomEntryResult>>;
}

const STEPPER_BUTTON =
  "grid size-12 place-items-center rounded-md border-2 border-ink bg-paper text-2xl font-black shadow-[0_3px_0_var(--color-ink)] active:translate-y-0.5 active:shadow-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-cobalt disabled:cursor-not-allowed disabled:border-ink/30 disabled:text-ink/30 disabled:shadow-none";

/** 이 기기에 남은 모드·난이도 기록 한 줄 */
function recordLine(mode: GameMode, difficulty: BotDifficulty): string {
  const name = `${MODE_INFO[mode].label} ${DIFFICULTY_INFO[difficulty].label}`;
  const record = readSoloRecord(mode, difficulty);
  if (record.wins + record.losses + record.draws === 0) return `${name}: 아직 기록이 없어요.`;
  return `${name}: ${formatRecord(record)}, 최고 ${record.bestStreak}연승`;
}

/** 방 생성 화면: 닉네임, 게임 모드, (혼자 연습하기면 AI 난이도), 목표 점수, 정답 힌트 */
export function CreateRoomScreen({ solo = false, connected, onBack, onSubmit }: Props) {
  const [nickname, setNickname] = useState("");
  const [mode, setMode] = useState<GameMode | null>(null);
  const [targetScore, setTargetScore] = useState(TARGET_SCORE_DEFAULT);
  const [hintEnabled, setHintEnabled] = useState(false);
  const [difficulty, setDifficulty] = useState<BotDifficulty>("NORMAL");
  const [errors, setErrors] = useState<FormErrors>({});
  const [pending, setPending] = useState(false);

  /** 사용자가 값을 고치면 그 칸의 오류와 폼 전체 오류를 지운다. */
  const clearError = (field: string): void => {
    setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));
  };

  const changeScore = (delta: number): void => {
    setTargetScore((score) => Math.min(TARGET_SCORE_MAX, Math.max(TARGET_SCORE_MIN, score + delta)));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (pending) return;

    // 서버와 같은 공용 스키마로 먼저 확인한다. 최종 판단은 서버가 한다.
    const draft = { nickname, mode: mode ?? undefined, targetScore, hintEnabled, botDifficulty: solo ? difficulty : null };
    const checked = createRoomSchema.safeParse(draft);
    if (!checked.success) {
      setErrors(issuesToFormErrors(checked.error.issues));
      return;
    }

    setErrors({});
    setPending(true);
    try {
      const result = await onSubmit(checked.data);
      if (!result.ok) setErrors(serverErrorToFormErrors(result.error));
    } finally {
      setPending(false);
    }
  };

  return (
    <ScreenLayout title={solo ? "혼자 연습하기" : "방 만들기"} onBack={onBack}>
      <Panel>
        <form noValidate onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-6">
          <TextField
            label="닉네임"
            autoFocus
            value={nickname}
            onChange={(event) => {
              setNickname(event.target.value);
              clearError("nickname");
            }}
            placeholder={solo ? "게임에 보일 이름" : "상대에게 보일 이름"}
            autoComplete="nickname"
            enterKeyHint="next"
            hint="1~10자로 입력해 주세요."
            error={errors.nickname}
          />

          <fieldset aria-describedby={errors.mode ? "mode-error" : undefined}>
            <legend className="text-sm font-bold">게임 모드</legend>
            <div className="mt-2 flex flex-col gap-2.5">
              {GAME_MODES.map((value) => {
                const info = MODE_INFO[value];
                return (
                  <label
                    key={value}
                    className="flex cursor-pointer items-center gap-3 rounded-md border-2 border-ink bg-white p-3 has-[:checked]:bg-signal-soft has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-cobalt"
                  >
                    <input
                      type="radio"
                      name="mode"
                      value={value}
                      checked={mode === value}
                      onChange={() => {
                        setMode(value);
                        clearError("mode");
                      }}
                      className="sr-only"
                    />
                    <span aria-hidden="true" className="flex gap-1">
                      <ManuscriptCell className="size-9 text-lg font-black">{info.front}</ManuscriptCell>
                      <ManuscriptCell className="size-9 text-lg font-black">{info.back}</ManuscriptCell>
                    </span>
                    <span className="min-w-0">
                      <span className="block font-extrabold">{info.label}</span>
                      <span className="block text-sm text-ink/75">{info.rule}</span>
                      <span className="block text-sm text-ink/75">예: {info.examples}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            {errors.mode && (
              <p id="mode-error" className="mt-1.5 text-sm font-semibold text-danger">
                {errors.mode}
              </p>
            )}
          </fieldset>

          {solo && (
            <fieldset>
              <legend className="text-sm font-bold">AI 난이도</legend>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {BOT_DIFFICULTIES.map((value) => (
                  <label
                    key={value}
                    className="cursor-pointer rounded-md border-2 border-ink bg-white px-2 py-3 text-center font-extrabold has-[:checked]:bg-signal-soft has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-cobalt"
                  >
                    <input
                      type="radio"
                      name="difficulty"
                      value={value}
                      checked={difficulty === value}
                      onChange={() => setDifficulty(value)}
                      className="sr-only"
                    />
                    {DIFFICULTY_INFO[value].label}
                  </label>
                ))}
              </div>
              <p className="mt-1.5 text-sm text-ink/70">{DIFFICULTY_INFO[difficulty].description}</p>
              {mode && (
                <p className="mt-1 text-sm font-semibold">{recordLine(mode, difficulty)}</p>
              )}
            </fieldset>
          )}

          <fieldset>
            <legend className="text-sm font-bold">목표 점수</legend>
            <div className="mt-2 flex items-center gap-4">
              <button
                type="button"
                aria-label="목표 점수 1점 내리기"
                onClick={() => changeScore(-1)}
                disabled={targetScore <= TARGET_SCORE_MIN}
                className={STEPPER_BUTTON}
              >
                −
              </button>
              <output aria-live="polite" className="min-w-[4.5rem] text-center text-4xl font-black">
                {targetScore}
                <span className="ml-0.5 text-lg font-bold">점</span>
              </output>
              <button
                type="button"
                aria-label="목표 점수 1점 올리기"
                onClick={() => changeScore(1)}
                disabled={targetScore >= TARGET_SCORE_MAX}
                className={STEPPER_BUTTON}
              >
                +
              </button>
            </div>
            <p className={`mt-1.5 text-sm ${errors.targetScore ? "font-semibold text-danger" : "text-ink/70"}`}>
              {errors.targetScore ?? `${TARGET_SCORE_MIN}~${TARGET_SCORE_MAX}점 중에서 골라요. 이 점수에 먼저 도달하면 이겨요.`}
            </p>
          </fieldset>

          <div>
            <label className="flex cursor-pointer items-center justify-between gap-4">
              <span className="text-sm font-bold">정답 힌트</span>
              <input
                type="checkbox"
                role="switch"
                checked={hintEnabled}
                onChange={(event) => setHintEnabled(event.target.checked)}
                aria-describedby="hint-help"
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className="relative h-8 w-14 shrink-0 rounded-full border-2 border-ink bg-white transition-colors peer-checked:bg-cobalt peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cobalt after:absolute after:top-0.5 after:left-0.5 after:size-6 after:rounded-full after:border-2 after:border-ink after:bg-paper after:transition-transform peer-checked:after:translate-x-6"
              />
            </label>
            <p id="hint-help" className="mt-1.5 text-sm text-ink/70">
              흔한 단어가 없는 글자가 나오면 15초 뒤 정답 하나를 흐리게 보여 줘요.
            </p>
          </div>

          {errors.form && (
            <p role="alert" className="text-sm font-semibold text-danger">
              {errors.form}
            </p>
          )}

          <Button type="submit" disabled={!connected || pending}>
            {solo ? (pending ? "준비하는 중…" : "시작하기") : pending ? "방을 만드는 중…" : "방 만들기"}
          </Button>
        </form>
      </Panel>
    </ScreenLayout>
  );
}
