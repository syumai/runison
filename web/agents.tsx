import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  ArrowDown,
  Check,
  Copy,
  Download,
  ShieldCheck,
  Terminal,
  MessageSquare,
  Layers,
  Code2,
  Globe,
  BookOpen,
} from "lucide-react";
import skillFile from "../skills/runison/SKILL.md?url&no-inline";
import "./agents.css";

const endpoint = "https://runison.syumai.app/mcp";
const install = "npx skills add syumai/runison --skill runison";
const examples = [
  {
    icon: Globe,
    title: ["Share a live poll", "投票アプリを公開"],
    text: [
      "Create a multi-file TypeScript room on Runison using the poll template. Change the choices to cats and dogs. Deploy a five-minute server preview, check that voting works and send me both links.",
      "Runison で TypeScript の複数ファイルのルームを作って。poll テンプレートの選択肢を犬と猫に変更し、5 分間のサーバープレビューを公開して。投票できることを確認し、ルームとプレビューの URL を教えて。",
    ],
  },
  {
    icon: Code2,
    title: ["Build a React demo", "React のデモを作成"],
    text: [
      "Use Runison’s React counter template in TypeScript. Add a reset button and a running total of clicks. Deploy an HTML preview for three minutes and share the room and preview URLs.",
      "Runison の TypeScript 版 React counter にリセットボタンと累計クリック数を追加して。HTML プレビューを 3 分間公開し、ルームとプレビューの URL を教えて。",
    ],
  },
  {
    icon: BookOpen,
    title: ["Review an existing room", "既存のコードをレビュー"],
    text: [
      "Read this Runison room and explain how the entry file works. Point out one edge case and suggest a test. Do not edit, run or deploy anything. Room URL: [paste link]",
      "次の Runison ルームを読み、エントリーファイルの処理を説明して。見落としやすいケースを 1 つ挙げ、テストを提案して。編集・実行・公開はしないで。ルーム URL は [ここに貼り付け]",
    ],
  },
  {
    icon: Terminal,
    title: ["Run a Python script", "Python を実行"],
    text: [
      "Create a Python room in Runison. Write a script that counts the most frequent words in a short sample paragraph. Run it, check the result and share the output and room URL.",
      "Runison で Python のルームを作成し、短い架空の英文から出現頻度が高い単語を集計するスクリプトを書いて。実行結果を確認し、出力とルームの URL を教えて。",
    ],
  },
];

function CopyButton({
  text,
  label,
  ja,
}: {
  text: string;
  label: string;
  ja: boolean;
}) {
  const [status, setStatus] = useState<"idle" | "done" | "failed">("idle");
  const timer = useRef<number>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      className="guide-copy"
      aria-label={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setStatus("done");
        } catch {
          setStatus("failed");
        }
        clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setStatus("idle"), 2400);
      }}
    >
      {status === "done" ? <Check /> : <Copy />}
      <span aria-live="polite">
        {status === "done"
          ? ja
            ? "コピー済み"
            : "Copied"
          : status === "failed"
            ? ja
              ? "手動でコピー"
              : "Select text"
            : ja
              ? "コピー"
              : "Copy"}
      </span>
    </button>
  );
}

export default function Guide() {
  const [ja, setJa] = useState(() => navigator.language.startsWith("ja"));
  const [tab, setTab] = useState(0);
  useEffect(() => {
    if (location.hash === "#skill")
      document.getElementById("skill")?.scrollIntoView();
  }, []);
  const lang = ja ? 1 : 0;
  const setup = ja
    ? `Runison のリモート MCP サーバーを、このクライアントに runison という名前で接続して。URL は ${endpoint}、方式は Streamable HTTP、認証は不要です。既存の設定は残し、接続後に list_templates で TypeScript のテンプレートを確認して。ルームはまだ作らないで。`
    : `Connect this client to Runison’s remote MCP server as runison. Use Streamable HTTP at ${endpoint} with no authentication. Preserve existing settings. Verify the connection by calling list_templates for TypeScript. Do not create a room yet.`;
  const tabs = [
    ja ? "接続プロンプト" : "Setup prompt",
    "Codex",
    "Claude Code",
    "URL",
  ];
  const value = [
    setup,
    `codex mcp add runison --url ${endpoint}`,
    `claude mcp add --transport http runison ${endpoint}`,
    endpoint,
  ][tab];
  return (
    <main className="home agent-guide" lang={ja ? "ja" : "en"}>
      <div className="guide-intro">
        <div className="guide-heading">
          <h1>
            Runison <span>MCP</span>
          </h1>
          <button className="guide-language" onClick={() => setJa(!ja)}>
            <Globe />
            {ja ? "English" : "日本語"}
          </button>
        </div>
        <p>
          {ja
            ? "コーディングエージェントからルームを作成し、コードを共同編集して、プレビューを共有できます。"
            : "Create rooms, edit code together and share live previews from your coding agent."}
        </p>
      </div>
      <section className="guide-panel">
        <h2>
          <Terminal />
          {ja ? "エージェントを接続" : "Connect your agent"}
        </h2>
        <div className="guide-tabs">
          {tabs.map((label, i) => (
            <button key={i} aria-pressed={i === tab} onClick={() => setTab(i)}>
              {label}
            </button>
          ))}
        </div>
        <div className="guide-snippet">
          {tab === 0 ? <p>{value}</p> : <code>{value}</code>}
          <CopyButton
            text={value}
            label={(ja ? "コピー " : "Copy ") + tabs[tab]}
            ja={ja}
          />
        </div>
        <p className="guide-note">
          {tab === 0
            ? ja
              ? "上の文章をエージェントに貼り付けてください。手動で設定する場合はクライアント名か URL を選択します。"
              : "Paste this into your agent’s chat, or choose a client above for its terminal command."
            : tab === 3
              ? ja
                ? "Streamable HTTP 対応のクライアントに登録してください。API キーは不要です。"
                : "Add this URL to any Streamable HTTP client. No API key required."
              : ja
                ? "ターミナルで実行し、新しいセッションで Runison のツールが使えることを確認してください。"
                : "Run in your terminal, then start a new session and check for Runison tools."}{" "}
          <a href="#skill">
            Runison Skill
            <ArrowDown />
          </a>
        </p>
      </section>
      <section className="guide-examples">
        <h2>
          <MessageSquare />
          {ja ? "接続後に試せるプロンプト" : "Prompts to try"}
        </h2>
        <p className="guide-warning">
          <ShieldCheck />
          {ja
            ? "リンクを知っている人は誰でもルームを編集・実行でき、プレビューも閲覧できます。秘密情報は入力しないでください。"
            : "Anyone with a room link can edit and run code. Preview links are public too. Keep secrets out."}
        </p>
        <div className="guide-grid">
          {examples.map(({ icon: Icon, title, text }) => (
            <article key={title[0]}>
              <h3>
                <Icon />
                {title[lang]}
              </h3>
              <p>{text[lang]}</p>
              <CopyButton
                text={text[lang]}
                label={(ja ? "コピー " : "Copy ") + title[lang]}
                ja={ja}
              />
            </article>
          ))}
        </div>
      </section>
      <section className="guide-panel" id="skill">
        <h2>
          <Layers />
          Runison Skill
        </h2>
        <p>
          {ja
            ? "任意の追加設定です。ルームの変更が競合したときの対処や、HTTP サーバーと HTML プレビューの使い分けをエージェントに伝えます。MCP の接続は別途必要です。"
            : "This optional skill teaches your agent how to handle conflicting edits and choose between server and HTML previews. Connect MCP separately."}
        </p>
        <div className="guide-snippet">
          <code>{install}</code>
          <CopyButton
            text={install}
            label={ja ? "インストールコマンドをコピー" : "Copy skill command"}
            ja={ja}
          />
        </div>
        <div className="guide-links">
          <a href={skillFile} download="SKILL.md">
            <Download />
            SKILL.md
          </a>
          <a
            href="https://github.com/syumai/runison/tree/main/skills/runison"
            target="_blank"
            rel="noreferrer"
          >
            GitHub
            <ArrowUpRight />
          </a>
        </div>
      </section>
    </main>
  );
}
