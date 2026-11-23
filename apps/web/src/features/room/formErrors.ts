// apps/web/src/features/room/formErrors.ts

import { ERROR_CODES } from "@word-battle/shared";
import type { ClientError } from "../../lib/request";

/** 필드 이름 → 오류 문구. 특정 필드에 속하지 않는 오류는 "form" 에 담는다. */
export type FormErrors = Partial<Record<string, string>>;

interface IssueLike {
  code: string;
  message: string;
  path: ReadonlyArray<PropertyKey>;
}

/** 라이브러리 기본 문구(영어) 대신 보여 줄 필드별 안내 */
const FALLBACK_MESSAGE: Record<string, string> = {
  nickname: "닉네임을 확인해 주세요.",
  mode: "게임 모드를 골라 주세요.",
  targetScore: "목표 점수는 3~20점 중에서 골라 주세요.",
  roomCode: "방 코드를 확인해 주세요.",
};

/** 공용 스키마 검증 결과를 필드별 오류로 바꾼다. 필드마다 첫 번째 오류만 남긴다. */
export function issuesToFormErrors(issues: ReadonlyArray<IssueLike>): FormErrors {
  const errors: FormErrors = {};
  for (const issue of issues) {
    const field = issue.path.length > 0 ? String(issue.path[0]) : "form";
    if (errors[field]) continue;
    errors[field] =
      issue.code === "custom"
        ? issue.message
        : (FALLBACK_MESSAGE[field] ?? "입력한 내용을 확인해 주세요.");
  }
  return errors;
}

/** 방 코드 때문에 입장할 수 없는 경우는 방 코드 칸 아래에 보여 준다. */
const ROOM_CODE_ERRORS = new Set<string>([
  ERROR_CODES.ROOM_NOT_FOUND,
  ERROR_CODES.ROOM_FULL,
  ERROR_CODES.ROOM_ALREADY_STARTED,
]);

/** 서버 응답 오류를 필드별 오류로 바꾼다. */
export function serverErrorToFormErrors(error: ClientError): FormErrors {
  if (error.field) return { [error.field]: error.message };
  if (ROOM_CODE_ERRORS.has(error.code)) return { roomCode: error.message };
  return { form: error.message };
}
