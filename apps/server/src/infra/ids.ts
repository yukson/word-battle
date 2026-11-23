// apps/server/src/infra/ids.ts

import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from "@word-battle/shared";

/** 식별자 생성기. 테스트에서는 예측 가능한 구현으로 바꿔 끼운다. */
export interface IdGenerator {
  roomCode(): string;
  playerId(): string;
  reconnectToken(): string;
  gameId(): string;
  roundId(): string;
}

export const cryptoIdGenerator: IdGenerator = {
  roomCode(): string {
    let code = "";
    for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
      code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
    }
    return code;
  },
  playerId(): string {
    return randomUUID();
  },
  reconnectToken(): string {
    return randomBytes(24).toString("base64url");
  },
  gameId(): string {
    return randomUUID();
  },
  roundId(): string {
    return randomUUID();
  },
};
