// apps/web/src/features/room/HomeScreen.tsx

import { Button } from "../../components/Button";
import { Panel } from "../../components/Panel";
import { ScreenLayout } from "../../components/ScreenLayout";
import { TitleBoard } from "../../components/TitleBoard";

interface Props {
  notice: string | null;
  onCreate: () => void;
  onJoin: () => void;
  onSolo: () => void;
}

/** 메인 화면: 방 만들기 / 방 코드로 입장 / 혼자 연습하기 */
export function HomeScreen({ notice, onCreate, onJoin, onSolo }: Props) {
  return (
    <ScreenLayout centered>
      <TitleBoard />

      <p className="text-center text-base font-semibold text-white">
        <span className="block">3초 안에 글자를 고르고,</span>
        <span className="block">30초 안에 단어를 먼저 제출하세요.</span>
      </p>

      {notice && (
        <p
          role="status"
          className="w-full rounded-md border-2 border-ink bg-signal-soft px-4 py-3 text-sm font-semibold shadow-[0_4px_0_var(--color-ink)]"
        >
          {notice}
        </p>
      )}

      <Panel className="flex flex-col gap-4">
        <Button onClick={onCreate}>방 만들기</Button>
        <Button variant="secondary" onClick={onJoin}>
          방 코드로 입장
        </Button>
        <Button variant="secondary" onClick={onSolo}>
          혼자 연습하기
        </Button>
      </Panel>

      <p className="text-center text-sm text-white/80">
        친구와 각자 기기에서 같은 방 코드로 들어오면 대결할 수 있어요. 상대가 없으면 AI와 연습해 보세요.
      </p>

      <footer className="text-center text-xs leading-relaxed text-white/70">
        <p>
          한국어 단어:{" "}
          <a
            href="https://opendict.korean.go.kr/"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:text-white"
          >
            국립국어원 우리말샘
          </a>{" "}
          (
          <a
            href="https://creativecommons.org/licenses/by-sa/2.0/kr/"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:text-white"
          >
            CC BY-SA 2.0 KR
          </a>
          )
        </p>
        <p>
          영어 단어:{" "}
          <a
            href="https://wordnet.princeton.edu/"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:text-white"
          >
            Princeton WordNet
          </a>
        </p>
        <p>
          예시 단어 빈도:{" "}
          <a
            href="https://github.com/hermitdave/FrequencyWords"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:text-white"
          >
            FrequencyWords
          </a>{" "}
          (
          <a
            href="https://creativecommons.org/licenses/by-sa/4.0/"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:text-white"
          >
            CC BY-SA 4.0
          </a>
          )
        </p>
      </footer>
    </ScreenLayout>
  );
}
