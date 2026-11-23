# 단어 순발력 배틀

두 명이 방 코드로 접속해 실시간으로 겨루는 단어 게임입니다.
각자 3초 안에 글자 하나를 몰래 고르면 두 글자가 공개되고, 그 글자로 시작하고 끝나는 단어를 30초 안에 먼저 제출한 사람이 1점을 얻습니다.

- 모드: 영어 / 한글 자음 / 한글 모음
- 혼자 연습하기: AI 상대와 같은 규칙으로 대결합니다. 난이도는 쉬움 / 보통 / 어려움이고, 난이도마다 AI가 아는 단어 범위(빈도 순위)와 답하는 속도, 놓치는 확률이 다릅니다. 전적과 최고 연승은 그 브라우저(localStorage)에만 저장됩니다.
- 구성: React + Vite + Tailwind (apps/web), Node.js + Express + Socket.IO (apps/server), 공용 규칙·타입 (packages/shared), 사전 생성기 (packages/dictionary-builder)
- 필요 환경: Node.js 22.13 이상

## 로컬에서 실행

```bash
npm install
npm run build:dict -- --urimalsaem "<우리말샘 JSON 폴더>"   # 사전 파일 만들기 (처음 한 번)
npm run dev                                               # 서버 3001 + 화면 5173
```

- 사전 파일: `apps/server/data/dict.sqlite`. 개발 모드에서 파일이 없거나 한 언어가 비어 있으면 임시 단어 목록으로 실행됩니다.
- 테스트: `npm test`

## 배포 (Render 무료 플랜)

서버 하나가 게임 서버와 웹 화면을 함께 제공합니다. 설정은 `render.yaml`에 있습니다.

1. 이 저장소를 GitHub에 올립니다. 사전 파일(`apps/server/data/dict.sqlite`)도 함께 올라가야 합니다.
2. Render 대시보드에서 **New → Blueprint**를 누르고 저장소를 고른 뒤 **Apply**를 누릅니다.
3. 빌드가 끝나면 `https://<서비스 이름>.onrender.com` 주소로 접속합니다.

무료 플랜은 15분 동안 접속이 없으면 잠들었다가 다음 접속 때 다시 깨어납니다. 잠들거나 다시 배포하면 열려 있던 방은 사라집니다.

## 단어 데이터 출처

- 한국어: [국립국어원 우리말샘](https://opendict.korean.go.kr/) — [CC BY-SA 2.0 KR](https://creativecommons.org/licenses/by-sa/2.0/kr/)
  - 저장소에 포함된 사전 파일은 우리말샘 데이터를 가공한 것으로, 같은 CC BY-SA 2.0 KR 조건을 따릅니다.
- 영어: [Princeton WordNet](https://wordnet.princeton.edu/) — WordNet License
- 무승부 예시 단어의 사용 빈도: [FrequencyWords](https://github.com/hermitdave/FrequencyWords) (OpenSubtitles 2018) — [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
  - 정답 판정에는 쓰지 않고, 무승부 라운드에서 자주 쓰는 단어부터 예시로 보여 주는 데만 씁니다.
  - 이미 만든 사전 파일에 빈도 순위만 다시 넣으려면 `npm run rank:dict` 를 실행합니다. (`npm run build:dict` 는 자동으로 넣습니다.)
