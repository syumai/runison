import { createRoot } from "react-dom/client";
import { lazy, Suspense, useState } from "react";
import { Moon, Sun, Plug } from "lucide-react";
import { defaults, PersonalSettings } from "./preferences.tsx";
import { Home } from "./home.tsx";
import { RoomLoading } from "./room-loading.tsx";
import "@fontsource-variable/inter/index.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "./style.css";
import "./controls.css";
import "./room-shell.css";

const Room = lazy(() => import("./room.tsx"));
const Guide = lazy(() => import("./agents.tsx"));
const guide = /^\/agents\/?$/.test(location.pathname);
const id = location.pathname.split("/")[2];
function App() {
  const [prefs, setPrefs] = useState(defaults);
  const [dark, setDark] = useState(() => localStorage.theme === "dark");
  return (
    <div className={"app" + (dark ? " dark" : "") + (id ? " ide" : "")}>
      <header>
        <div className="nav">
          <a className="brand" href="/">
            <img width="35" height="35" src="/mark.svg" alt="" />
            Runison
          </a>
          {id && (
            <div className="room-id">
              <span>/</span>
              <code>{decodeURIComponent(id)}</code>
            </div>
          )}
          <div className="tools">
            {!id && (
              <a
                href="/agents"
                className="mcp-link"
                aria-current={guide ? "page" : undefined}
              >
                <Plug />
                MCP
              </a>
            )}
            <a
              href="https://github.com/syumai/runison"
              target="_blank"
              rel="noreferrer"
              className="github"
              aria-label="GitHub"
            >
              <svg viewBox="0 0 24 24" width="20" fill="currentColor">
                <path d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.3c-3.3.7-4-1.4-4-1.4-.5-1.4-1.3-1.7-1.3-1.7-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.9 2.8 1.4 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.2-3.2 0 0 1-.3 3.3 1.2a11 11 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.7 1.7.3 2.9.2 3.2.7.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.5.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .3" />
              </svg>
              GitHub
            </a>
            <button
              className="icon"
              aria-label="Toggle theme"
              onClick={() => {
                localStorage.theme = dark ? "light" : "dark";
                setDark(!dark);
              }}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <PersonalSettings prefs={prefs} setPrefs={setPrefs} />
          </div>
        </div>
      </header>
      {id ? (
        <Suspense fallback={<RoomLoading />}>
          <Room id={decodeURIComponent(id)} dark={dark} prefs={prefs} />
        </Suspense>
      ) : guide ? (
        <Suspense fallback={<main>Opening guide…</main>}>
          <Guide />
        </Suspense>
      ) : (
        <Home />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
