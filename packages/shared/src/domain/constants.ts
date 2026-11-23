// packages/shared/src/domain/constants.ts

/** 한 방의 최대 인원 (기획서 §3.3) */
export const MAX_PLAYERS = 2;

/** 방 코드: 영문 대문자 + 숫자 6자리 (기획서 §3.2). 혼동 문자(O/0/I/1)는 제외하지 않는다. */
export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

/** 닉네임 길이(글자 수 기준) */
export const NICKNAME_MIN_LENGTH = 1;
export const NICKNAME_MAX_LENGTH = 10;

/** 승리 목표 점수 (기획서 §6.2) */
export const TARGET_SCORE_MIN = 3;
export const TARGET_SCORE_MAX = 20;
export const TARGET_SCORE_DEFAULT = 5;

/** 게임 모드: 영어 / 한글 자음 / 한글 모음 (기획서 §2) */
export const GAME_MODES = ["EN", "KO_CONSONANT", "KO_VOWEL"] as const;
export type GameMode = (typeof GAME_MODES)[number];

/** 정답으로 인정하는 단어의 최소 글자 수. 한 글자 단어는 인정하지 않는다. */
export const MIN_WORD_LENGTH = 2;

/** 글자 선택 시간. 두 사람이 일찍 내더라도 항상 끝까지 기다린 뒤 공개한다. */
export const LETTER_PHASE_MS = 3_000;
/** 단어 입력 시간 (기획서 §2) */
export const WORD_PHASE_MS = 30_000;
/** 라운드 결과를 보여 준 뒤 다음 라운드로 자동 진행하기까지의 시간 */
export const RESULT_PHASE_MS = 5_000;

/** 이 횟수만큼 연속 무승부면 게임을 끝낸다. 점수가 높은 쪽이 이기고 같으면 무승부다. */
export const MAX_CONSECUTIVE_DRAWS = 5;
/** 랜덤 글자가 포함된 조합에 단어가 없을 때 랜덤 글자만 다시 뽑는 최대 횟수 (기획서 §5.1) */
export const MAX_LETTER_REDRAWS = 10;
/** 두 사람이 직접 고른 조합에 단어가 없을 때 글자 선택을 다시 하는 최대 횟수 */
export const MAX_VOID_RESTARTS = 10;

/** 연결이 끊긴 플레이어를 기다리는 시간 (기획서 §5.2). 지나면 나간 것으로 처리한다. */
export const RECONNECT_WAIT_MS = 30_000;

/** 자주 쓰는 단어가 없는 조합일 때, 단어 입력이 시작된 뒤 이 시간이 지나면 정답 하나를 힌트로 보여 준다 */
export const HINT_AFTER_MS = 15_000;

/** 무승부 라운드 결과에서 보여 주는 정답 예시 단어 수 */
export const DRAW_EXAMPLE_WORD_COUNT = 3;

/** 혼자 연습하기(AI 상대) 난이도: 쉬움 / 보통 / 어려움 */
export const BOT_DIFFICULTIES = ["EASY", "NORMAL", "HARD"] as const;
export type BotDifficulty = (typeof BOT_DIFFICULTIES)[number];
