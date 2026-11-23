// apps/server/src/__tests__/roomSchemas.test.ts

import { describe, expect, it } from "vitest";
import {
  createRoomSchema,
  joinRoomSchema,
  nicknameSchema,
  readySchema,
  roomCodeSchema,
} from "@word-battle/shared";

describe("nicknameSchema", () => {
  it("앞뒤 공백을 제거한다", () => {
    expect(nicknameSchema.parse("  허윤  ")).toBe("허윤");
  });

  it("1자와 10자는 허용한다", () => {
    expect(nicknameSchema.safeParse("A").success).toBe(true);
    expect(nicknameSchema.safeParse("가나다라마바사아자차").success).toBe(true);
  });

  it("빈 값·공백만 있는 값·11자는 거부한다", () => {
    expect(nicknameSchema.safeParse("").success).toBe(false);
    expect(nicknameSchema.safeParse("    ").success).toBe(false);
    expect(nicknameSchema.safeParse("가나다라마바사아자차카").success).toBe(false);
  });

  it("글자 수는 코드 포인트 기준으로 센다 (이모지 10개는 허용, 11개는 거부)", () => {
    expect(nicknameSchema.safeParse("😀".repeat(10)).success).toBe(true);
    expect(nicknameSchema.safeParse("😀".repeat(11)).success).toBe(false);
  });

  it("분리된 한글 자모는 NFC로 합친 뒤 글자 수를 센다", () => {
    const decomposed = "한".normalize("NFD");
    expect(nicknameSchema.parse(decomposed)).toBe("한");
  });

  it("제어 문자는 거부한다", () => {
    expect(nicknameSchema.safeParse("a\u0000b").success).toBe(false);
    expect(nicknameSchema.safeParse("a\nb").success).toBe(false);
  });

  it("문자열이 아니면 거부한다", () => {
    expect(nicknameSchema.safeParse(123).success).toBe(false);
    expect(nicknameSchema.safeParse(null).success).toBe(false);
  });

  it("사용자에게 보여 줄 수 있는 한국어 문구를 담는다", () => {
    const result = nicknameSchema.safeParse("");
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.code).toBe("custom");
      expect(result.error.issues[0]?.message).toContain("닉네임");
    }
  });
});

describe("roomCodeSchema", () => {
  it("소문자와 공백을 정규화한다", () => {
    expect(roomCodeSchema.parse("  ab12cd ")).toBe("AB12CD");
  });

  it("O/0/I/1 같은 혼동 문자도 그대로 허용한다", () => {
    expect(roomCodeSchema.parse("O0I1AB")).toBe("O0I1AB");
  });

  it("길이나 문자가 맞지 않으면 거부한다", () => {
    for (const bad of ["", "ABC12", "ABC1234", "ABC-12", "가나다라마바"]) {
      expect(roomCodeSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe("createRoomSchema", () => {
  const base = { nickname: "방장", mode: "EN" } as const;

  it("targetScore 를 생략하면 기본값 5를 사용한다", () => {
    expect(createRoomSchema.parse(base).targetScore).toBe(5);
  });

  it("targetScore 3과 20은 허용하고 2와 21은 거부한다", () => {
    expect(createRoomSchema.safeParse({ ...base, targetScore: 3 }).success).toBe(true);
    expect(createRoomSchema.safeParse({ ...base, targetScore: 20 }).success).toBe(true);
    expect(createRoomSchema.safeParse({ ...base, targetScore: 2 }).success).toBe(false);
    expect(createRoomSchema.safeParse({ ...base, targetScore: 21 }).success).toBe(false);
    expect(createRoomSchema.safeParse({ ...base, targetScore: 5.5 }).success).toBe(false);
  });

  it("hintEnabled 를 생략하면 힌트를 끈 방으로 만들고, 불리언이 아니면 거부한다", () => {
    expect(createRoomSchema.parse(base).hintEnabled).toBe(false);
    expect(createRoomSchema.parse({ ...base, hintEnabled: true }).hintEnabled).toBe(true);
    expect(createRoomSchema.safeParse({ ...base, hintEnabled: "yes" }).success).toBe(false);
  });

  it("허용되지 않은 모드는 거부한다", () => {
    expect(createRoomSchema.safeParse({ ...base, mode: "JP" }).success).toBe(false);
  });

  it("세 가지 모드를 모두 허용한다", () => {
    for (const mode of ["EN", "KO_CONSONANT", "KO_VOWEL"]) {
      expect(createRoomSchema.safeParse({ ...base, mode }).success).toBe(true);
    }
  });
});

describe("joinRoomSchema / readySchema", () => {
  it("방 코드와 닉네임을 함께 정규화한다", () => {
    expect(joinRoomSchema.parse({ roomCode: " abc123 ", nickname: " 손님 " })).toEqual({
      roomCode: "ABC123",
      nickname: "손님",
    });
  });

  it("ready 는 boolean 만 허용한다", () => {
    expect(readySchema.safeParse({ ready: true }).success).toBe(true);
    expect(readySchema.safeParse({ ready: "true" }).success).toBe(false);
    expect(readySchema.safeParse({}).success).toBe(false);
  });
});
