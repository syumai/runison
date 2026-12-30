import type { Language } from "../shared/languages.ts";
import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Globe,
  RotateCw,
  Square,
  Terminal,
} from "lucide-react";
import "./hosting.css";

export type Server = {
  url: string;
  token: string;
  id: string;
  expiresAt: number;
};
export async function launch(
  language: Language,
  code: string,
): Promise<Server> {
  const response = await fetch("/api/servers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ language, code }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}
export async function shutdown(server: Server) {
  const response = await fetch("/api/servers/" + server.id, {
    method: "DELETE",
    headers: { "X-Stop-Token": server.token },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok && response.status !== 404)
    throw new Error("Could not stop server. Try again.");
}
export function RunMode({
  language,
  server,
  disabled,
  onChange,
}: {
  language: Language;
  disabled: boolean;
  server: boolean;
  onChange: (server: boolean) => void;
}) {
  const popover = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!popover.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div className="run-mode" ref={popover}>
      <button
        ref={trigger}
        disabled={disabled}
        title="Run mode"
        aria-label="Run mode"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ChevronDown />
      </button>
      {open && !disabled && (
        <div className="run-options">
          {[false, true].map((http) => (
            <button
              key={String(http)}
              aria-pressed={server === http}
              onClick={() => {
                trigger.current?.focus();
                onChange(http);
                setOpen(false);
              }}
            >
              {http ? <Globe /> : <Terminal />}
              {http ? "HTTP server" : "Script"}
              {server === http && <Check />}
            </button>
          ))}
          <p>
            {
              {
                javascript:
                  "Export a fetch handler or listen on process.env.PORT.",
                typescript:
                  "Export a fetch handler or listen on process.env.PORT.",
                python: "Define fetch(request) returning a dict with a body.",
                perl: "Define sub fetch returning a hashref with a body.",
                ruby: "Define fetch(request) returning a hash with a body.",
                php: "Render HTML with $request and persistent $state.",
              }[language]
            }{" "}
            Anyone with the URL can send requests for up to 5 minutes.
          </p>
        </div>
      )}
    </div>
  );
}

export function ServerBar({
  server,
  stop,
  refresh,
}: {
  server: Server;
  stop: () => Promise<void>;
  refresh: () => void;
}) {
  const [now, tick] = useState(Date.now);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((server.expiresAt - now) / 1000));
  return (
    <div className="server-bar">
      <span title="Time remaining">
        <Globe />
        {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
      </span>
      <a href={server.url} rel="noreferrer" target="_blank" title="Open server">
        <span>{server.url}</span>
        <ExternalLink />
      </a>
      <button
        title="Copy server URL"
        aria-label="Copy server URL"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(server.url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          } catch {
            setError("Copy the URL from the link.");
          }
        }}
      >
        {copied ? <Check /> : <Copy />}
      </button>
      <button
        title="Reload preview"
        aria-label="Reload preview"
        onClick={refresh}
      >
        <RotateCw />
      </button>
      <button
        title="Stop server"
        aria-label="Stop server"
        onClick={() => stop().catch((e) => setError(e.message))}
      >
        <Square /> Stop
      </button>
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
