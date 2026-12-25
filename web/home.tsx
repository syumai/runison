import { useState, type FormEvent } from "react";
import {
  Plus,
  Link2,
  ArrowRight,
  History,
  Check,
  ArrowUpRight,
  Users,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { languages, type Language, validRoomId } from "../shared/languages.ts";
import { Logo } from "./language.tsx";
import { recent } from "./recent.ts";

export function Home() {
  const [join, setJoin] = useState(false);
  const [language, choose] = useState<Language>("javascript");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rooms, setRooms] = useState(recent);
  async function open(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (join) {
      let id = String(new FormData(e.currentTarget).get("room")).trim();
      try {
        if (id.includes("/"))
          id = decodeURIComponent(
            new URL(id, location.origin).pathname.match(
              /^\/rooms\/([^/]+)\/?$/,
            )?.[1] ?? "",
          );
      } catch {
        id = "";
      }
      if (!validRoomId(id))
        return setError("Enter a room link or an ID of up to 20 characters.");
      location.assign("/rooms/" + encodeURIComponent(id));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language }),
      });
      if (!res.ok) throw new Error();
      location.assign("/rooms/" + (await res.json()).id);
    } catch {
      setBusy(false);
      setError("Could not create the room. Please try again.");
    }
  }
  return (
    <main className="home">
      <section className="hero">
        <div>
          <h1>
            Code together.
            <br />
            <em>Run in sync.</em>
          </h1>
          <p>
            A real-time collaborative code playground.
            <br />
            Pick a language, share a link, and start coding.
          </p>
        </div>
        <img src="/keys.svg" alt="" />
      </section>
      <section className="card">
        <div className="tabs">
          {["New room", "Join room"].map((label, i) => (
            <button
              key={label}
              aria-pressed={join === !!i}
              onClick={() => {
                setJoin(!!i);
                setError("");
              }}
            >
              {i ? <Link2 /> : <Plus />}
              {label}
            </button>
          ))}
        </div>
        <form onSubmit={open}>
          {join ? (
            <label>
              Room link or ID
              <input
                name="room"
                placeholder="Paste a room link or enter an ID"
                required
                autoFocus
              />
            </label>
          ) : (
            <fieldset>
              <legend>Choose a language</legend>
              <div className="choices">
                {(Object.keys(languages) as Language[]).map((l) => (
                  <label key={l}>
                    <input
                      type="radio"
                      name="language"
                      value={l}
                      checked={l === language}
                      onChange={() => choose(l)}
                    />
                    <Logo language={l} />
                    {languages[l].name}
                    <span className="tick">{l === language && <Check />}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy ? "Creating…" : join ? "Join room" : "Create room"}
            <ArrowRight />
          </button>
        </form>
      </section>
      {rooms.length > 0 ? (
        <section className="recent">
          <h2>
            <History />
            Recent rooms
            <button
              onClick={() => {
                localStorage.removeItem("runisonRecent");
                setRooms([]);
              }}
            >
              Clear history
            </button>
          </h2>
          {rooms.map((r) => (
            <a key={r.id} href={"/rooms/" + encodeURIComponent(r.id)}>
              <Logo language={r.language} />
              {languages[r.language].name}
              <code>{r.id}</code>
              <time>{new Date(r.time).toLocaleDateString()}</time>
              <ArrowUpRight />
            </a>
          ))}
        </section>
      ) : (
        <div className="features">
          <span>
            <Users />
            Live collaboration
          </span>
          <span>
            <Terminal />
            Sandboxed execution
          </span>
          <span>
            <ShieldCheck />
            No sign-up required
          </span>
        </div>
      )}
    </main>
  );
}
