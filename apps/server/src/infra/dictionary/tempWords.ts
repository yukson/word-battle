// apps/server/src/infra/dictionary/tempWords.ts

import type { WordSource } from "./InMemoryDictionary";

/**
 * 3단계 진행 확인용 임시 단어 목록.
 * 기획서 §12 3단계 완료 기준("임시 단어 목록으로 여러 라운드 진행")을 위한 것이며,
 * 4단계에서 라이선스를 확인한 실제 사전 데이터로 교체한다.
 * 한 글자 단어는 인정 여부(Q8)가 정해지지 않아 넣지 않았다.
 */
export const TEMP_WORDS: WordSource = {
  en: [
    "ANT", "APPLE", "ARM", "BACK", "BALL", "BANK", "BEAR", "BELL", "BIRD", "BLACK",
    "BOAT", "BOOK", "BREAD", "BRICK", "BULB", "CAKE", "CAMP", "CAR", "CARD", "CAT",
    "CLOCK", "CLUB", "COAT", "COLD", "CRAB", "CUP", "DEER", "DESK", "DISK", "DOG",
    "DOOR", "DREAM", "DRUM", "DUCK", "EAR", "EARTH", "EGG", "EYE", "FARM", "FIRE",
    "FISH", "FOOD", "FORK", "FROG", "GAME", "GIFT", "GOLD", "GRASS", "GREEN", "HAND",
    "HAT", "HEART", "HILL", "HORSE", "HOUSE", "ICE", "INK", "IRON", "JAM", "JAR",
    "JUICE", "KEY", "KING", "KITE", "LAMP", "LEAF", "LION", "LOCK", "MAP", "MASK",
    "MILK", "MOON", "MOUSE", "NAME", "NEST", "NIGHT", "NOSE", "OAK", "OCEAN", "ORANGE",
    "OWL", "PARK", "PEAR", "PEN", "PIG", "PINK", "PLANT", "QUEEN", "QUIZ", "RAIN",
    "RING", "RISK", "RIVER", "ROAD", "ROCK", "ROSE", "SALT", "SAND", "SHIP", "SHOE",
    "SINK", "SNOW", "SOCK", "STAIR", "STAR", "SUN", "TABLE", "TASK", "TEA", "TIGER",
    "TOWN", "TREE", "TRUCK", "UMBRELLA", "VAN", "VASE", "WALL", "WATER", "WEB", "WIND",
    "WOLF", "YARD", "YEAR", "ZEBRA", "ZOO",
  ],
  ko: [
    "가게", "가구", "가방", "가수", "가족", "감자", "강물", "강아지", "개미", "거울",
    "겨울", "고구마", "고기", "고양이", "공부", "공원", "구두", "구름", "국밥", "기린",
    "기억", "기차", "김밥", "나라", "나무", "나비", "냄비", "노래", "다람쥐", "다리",
    "달걀", "도서관", "도시", "돼지", "라면", "마음", "머리", "모자", "무지개", "문제",
    "물고기", "미소", "바나나", "바다", "바람", "바지", "반지", "버스", "병원", "보리",
    "비누", "사과", "사람", "사랑", "사진", "상추", "생선", "선물", "소리", "수박",
    "시계", "신발", "아이", "안경", "야구", "여름", "오리", "우유", "의자", "이불",
    "자동차", "장미", "전화", "접시", "종이", "지도", "책상", "친구", "침대", "커피",
    "컴퓨터", "토끼", "파도", "포도", "하늘", "하마", "학교", "할머니", "호랑이",
  ],
};
