// apps/web/src/features/room/JoinRoomScreen.tsx

import { useState, type FormEvent } from "react";
import {
  ROOM_CODE_LENGTH,
  joinRoomSchema,
  type JoinRoomPayload,
  type RoomEntryResult,
} from "@word-battle/shared";
import { Button } from "../../components/Button";
import { Panel } from "../../components/Panel";
import { ScreenLayout } from "../../components/ScreenLayout";
import { TextField } from "../../components/TextField";
import type { ClientResult } from "../../lib/request";
import { issuesToFormErrors, serverErrorToFormErrors, type FormErrors } from "./formErrors";

interface Props {
  connected: boolean;
  onBack: () => void;
  onSubmit: (payload: JoinRoomPayload) => Promise<ClientResult<RoomEntryResult>>;
}

/** 입력 중인 방 코드를 대문자로 바꾸고 영문·숫자만 남긴다. */
function cleanRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, ROOM_CODE_LENGTH);
}

/** 방 입장 화면: 방 코드, 닉네임 */
export function JoinRoomScreen({ connected, onBack, onSubmit }: Props) {
  const [roomCode, setRoomCode] = useState("");
  const [nickname, setNickname] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [pending, setPending] = useState(false);

  /** 사용자가 값을 고치면 그 칸의 오류와 폼 전체 오류를 지운다. */
  const clearError = (field: string): void => {
    setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (pending) return;

    const checked = joinRoomSchema.safeParse({ roomCode, nickname });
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
    <ScreenLayout title="방 코드로 입장" onBack={onBack}>
      <Panel>
        <form noValidate onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-6">
          <TextField
            label="방 코드"
            autoFocus
            value={roomCode}
            onChange={(event) => {
              setRoomCode(cleanRoomCode(event.target.value));
              clearError("roomCode");
            }}
            placeholder="ABC123"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            hint={`방장에게 받은 ${ROOM_CODE_LENGTH}자리 코드를 입력해 주세요.`}
            error={errors.roomCode}
            inputClassName="text-center font-mono text-2xl font-extrabold tracking-[0.35em] slashed-zero placeholder:tracking-[0.35em]"
          />

          <TextField
            label="닉네임"
            value={nickname}
            onChange={(event) => {
              setNickname(event.target.value);
              clearError("nickname");
            }}
            placeholder="상대에게 보일 이름"
            autoComplete="nickname"
            enterKeyHint="go"
            hint="1~10자로 입력해 주세요."
            error={errors.nickname}
          />

          {errors.form && (
            <p role="alert" className="text-sm font-semibold text-danger">
              {errors.form}
            </p>
          )}

          <Button type="submit" disabled={!connected || pending}>
            {pending ? "입장하는 중…" : "입장하기"}
          </Button>
        </form>
      </Panel>
    </ScreenLayout>
  );
}
