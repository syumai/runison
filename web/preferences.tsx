import { useRef, type FormEvent } from "react";
import { UserRound, ChevronDown, X } from "lucide-react";
export type Preferences = { name: string; tabSize: number; vimMode: boolean };
export function defaults(): Preferences {
  let options;
  try {
    options = JSON.parse(localStorage["jsplayground-options"] || "{}");
  } catch {}
  return {
    name: (localStorage["jsplayground-username"] ||=
      sessionStorage.runisonGuest ||
      "Guest " + Math.floor(100 + Math.random() * 900)),
    tabSize: [2, 4, 8].includes(options?.tabSize) ? options.tabSize : 2,
    vimMode: !!options?.vimMode,
  };
}

export function PersonalSettings({
  prefs,
  setPrefs,
}: {
  prefs: Preferences;
  setPrefs: (p: Preferences) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const name = String(data.get("name")).trim() || prefs.name;
    const options = {
      vimMode: data.has("vim"),
      tabSize: Number(data.get("width")),
    };
    localStorage["jsplayground-username"] = name;
    localStorage["jsplayground-options"] = JSON.stringify(options);
    setPrefs({ name, ...options });
    dialog.current?.close();
  }

  return (
    <>
      <button
        className="account"
        aria-label="Personal settings"
        title="Personal settings"
        onClick={() => {
          dialog.current?.querySelector("form")?.reset();
          dialog.current?.showModal();
        }}
      >
        <span className="avatar">
          <UserRound />
        </span>
        <span className="username">{prefs.name}</span>
        <ChevronDown />
      </button>
      <dialog ref={dialog} aria-labelledby="personal">
        <form onSubmit={save}>
          <h2 id="personal">
            Personal settings
            <button
              type="button"
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </h2>
          <p>
            Saved in this browser for all rooms. Other people can see your
            display name.
          </p>
          <label className="field">
            Display name
            <input
              name="name"
              defaultValue={prefs.name}
              maxLength={32}
              required
            />
          </label>
          <label className="field">
            Tab width
            <span className="select-wrap">
              <select name="width" defaultValue={prefs.tabSize}>
                {[2, 4, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} spaces
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
          </label>
          <label className="check-row">
            <input type="checkbox" name="vim" defaultChecked={prefs.vimMode} />{" "}
            Vim mode
          </label>
          <button className="primary">Save settings</button>
        </form>
      </dialog>
    </>
  );
}
