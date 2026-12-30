import { Explorer, useExplorerDrop } from "./explorer.tsx";
import {
  useEffect,
  useRef,
  useState,
  useImperativeHandle,
  type Ref,
} from "react";
import {
  ChevronDown,
  ChevronRight,
  FilePlus2,
  Folder,
  FolderOpen,
  Files,
  PenLine,
  Trash2,
  X,
  Settings2,
  FileCode2,
  FileText,
  Braces,
} from "lucide-react";
import { extensions, main, type Project, type SourceFile } from "./project.ts";
import { Logo } from "./language.tsx";
import type { Language } from "../shared/languages.ts";
import "./files.css";

function Icon({ path }: { path: string }) {
  const ext = path.split(".").pop();
  const lang = (Object.keys(extensions) as Language[]).find(
    (l) => extensions[l] === ext,
  );
  if (ext === "tsx" || ext === "jsx")
    return <Logo language={ext === "tsx" ? "typescript" : "javascript"} />;
  if (lang) return <Logo language={lang} />;
  if (ext === "json") return <Braces />;
  if (ext === "txt" || ext === "md") return <FileText />;
  return <FileCode2 />;
}

export function RoomSettings({
  project,
  enabled,
  ready,
}: {
  project?: Project;
  enabled: boolean;
  ready: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  return (
    <>
      <button
        title="Room settings"
        aria-label="Room settings"
        disabled={!ready}
        onClick={() => {
          setError("");
          dialog.current?.querySelector("form")?.reset();
          dialog.current?.showModal();
        }}
      >
        <Settings2 />
      </button>
      <dialog ref={dialog} aria-label="Room settings">
        <form
          method="dialog"
          onSubmit={(e) => {
            if (
              (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                "value",
              ) === "save"
            ) {
              const data = new FormData(e.currentTarget);
              const problem = project?.configure(
                data.has("multi"),
                data.has("tsx"),
              );
              if (problem) {
                e.preventDefault();
                setError(problem);
              }
            }
          }}
        >
          <h2>
            Room settings
            <button aria-label="Close">
              <X />
            </button>
          </h2>
          <label key={String(enabled)} className="check-row">
            <input type="checkbox" defaultChecked={enabled} name="multi" />
            Multiple files
          </label>
          {project?.language === "typescript" && (
            <label key={"tsx" + project.tsx()} className="check-row">
              <input
                name="tsx"
                type="checkbox"
                defaultChecked={project.tsx()}
              />
              Use TSX for the entry file
            </label>
          )}
          <p>
            Shared with everyone in this room. Run starts from{" "}
            <strong>{project?.entry.path}</strong>. Disabling multiple files
            hides extra files without deleting them.
          </p>
          {error && <p role="alert">{error}</p>}
          <button value="save" className="save-room">
            Save room settings
          </button>
        </form>
      </dialog>
    </>
  );
}

export type TabCommand =
  | { type: "move"; delta: number }
  | { type: "jump"; index: number }
  | { type: "close" }
  | { type: "open"; path: string };
export type TabControl = (command: TabCommand) => string | undefined;
type Props = {
  ref: Ref<TabControl>;
  files: SourceFile[];
  project: Project;
  active: SourceFile;
  select: (id: string) => void;
};
export function FileBar({ files, project, active, select, ref }: Props) {
  const [tree, showTree] = useState(
    () => !matchMedia("(max-width: 700px)").matches,
  );
  const [tabs, setTabs] = useState([main]);
  const [folded, fold] = useState<string[]>([]);
  const [action, setAction] = useState<{
    title: string;
    file?: SourceFile;
    dir?: string;
  }>({ title: "New file" });
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const tab = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setTabs((t) =>
      Array.from(
        new Set([
          ...t.filter((id) => files.some((f) => f.id === id)),
          active.id,
        ]),
      ),
    );
  }, [active.id, files]);
  useEffect(
    () =>
      void tab.current?.scrollIntoView({ block: "nearest", inline: "nearest" }),
    [active.id, tabs],
  );
  function open(id: string) {
    select(id);
    if (matchMedia("(max-width: 700px)").matches) showTree(false);
  }
  const drop = useExplorerDrop(project, files, (dir, id) => {
    fold((paths) => paths.filter((path) => !dir.startsWith(path)));
    if (id) open(id);
  });
  function edit(title: string, file?: SourceFile, dir = "") {
    setAction({ title, file, dir });
    setError("");
    dialog.current?.showModal();
  }
  useEffect(() => {
    if (!dialog.current?.open || !input.current) return;
    const name = action.file?.path ?? action.dir ?? "";
    input.current.value = name;
    input.current.focus();
    input.current.setSelectionRange(name.lastIndexOf("/") + 1, name.length);
  }, [action]);
  function close(id: string) {
    const next = tabs.filter((t) => t !== id);
    if (active.id === id) open(next.at(-1) ?? main);
    setTabs(next.length ? next : [main]);
  }
  useImperativeHandle(ref, () => (command: TabCommand) => {
    switch (command.type) {
      case "close":
        if (tabs.length === 1 && active.id === main) return "Only one tab open";
        close(active.id);
        break;
      case "move": {
        const index = tabs.indexOf(active.id) + (command.delta % tabs.length);
        open(tabs[(index + tabs.length) % tabs.length]);
        break;
      }
      case "jump": {
        const id = tabs.at(command.index);
        if (!id) return "No such tab";
        open(id);
        break;
      }
      case "open": {
        const file = files.find((f) => f.path === command.path);
        if (!file) return "File not found";
        open(file.id);
      }
    }
  });
  function branch(prefix: string, level = 0): React.ReactNode {
    const children = files.filter((f) => f.path.startsWith(prefix));
    const dirs = [
      ...new Set(
        children
          .map((f) => f.path.slice(prefix.length))
          .filter((s) => s.includes("/"))
          .map((s) => s.split("/")[0]),
      ),
    ].sort();
    return (
      <>
        {dirs.map((name) => {
          const path = prefix + name + "/",
            closed = folded.includes(path);
          return (
            <div key={path}>
              <div
                className="file-row"
                data-dir={path}
                data-drop={drop.target === path}
                {...drop.draggable(path)}
                style={{ paddingLeft: 8 + level * 14 }}
              >
                <button
                  aria-expanded={!closed}
                  onClick={() =>
                    fold(
                      closed
                        ? folded.filter((s) => s !== path)
                        : [...folded, path],
                    )
                  }
                >
                  {closed ? <ChevronRight /> : <ChevronDown />}
                  {closed ? <Folder /> : <FolderOpen />}
                  <span>{name}</span>
                </button>
                <button
                  title={"New file in " + path}
                  onClick={() => edit("New file", undefined, path)}
                >
                  <FilePlus2 />
                </button>
              </div>
              {!closed && branch(path, level + 1)}
            </div>
          );
        })}
        {children
          .filter((f) => !f.path.slice(prefix.length).includes("/"))
          .sort((a, b) => a.path.localeCompare(b.path))
          .map((f) => (
            <div
              className="file-row"
              key={f.id}
              data-dir={prefix}
              {...(f.id === main ? {} : drop.draggable(f.path))}
              data-current={active.id === f.id}
              style={{ paddingLeft: 14 + level * 14 }}
            >
              <button title={f.path} onClick={() => open(f.id)}>
                <Icon path={f.path} />
                <span>{f.path.slice(prefix.length)}</span>
              </button>
              {f.id !== main && (
                <>
                  <button
                    aria-label={"Rename " + f.path}
                    title="Rename or move"
                    onClick={() => edit("Rename file", f)}
                  >
                    <PenLine />
                  </button>
                  <button
                    aria-label={"Delete " + f.path}
                    title="Delete file"
                    onClick={() => edit("Delete file", f)}
                  >
                    <Trash2 />
                  </button>
                </>
              )}
            </div>
          ))}
      </>
    );
  }
  return (
    <>
      {tree && (
        <Explorer>
          <aside
            className="file-tree"
            aria-label="Files"
            {...drop.events}
            data-drop={drop.target === ""}
            aria-busy={drop.busy}
          >
            <div className="tree-top">
              <strong title="Drop files or folders here to import at the root">
                {drop.busy ? "Reading…" : "Explorer"}
              </strong>
              <button
                title="New file"
                aria-label="New file"
                onClick={() => edit("New file")}
              >
                <FilePlus2 />
              </button>
              <button
                title="Hide explorer"
                aria-label="Hide explorer"
                onClick={() => showTree(false)}
              >
                <X />
              </button>
            </div>
            {branch("")}
          </aside>
        </Explorer>
      )}
      {drop.modal}
      <div className="file-bar">
        {!tree && (
          <button
            className="tree-switch"
            title="Show explorer"
            aria-label="Show explorer"
            onClick={() => showTree(true)}
          >
            <Files />
          </button>
        )}
        <div className="file-tabs" role="tablist" aria-label="Open files">
          {tabs.map((id) => {
            const f = files.find((file) => file.id === id);
            if (!f) return null;
            const leaf = f.path.split("/").at(-1);
            const selected = id === active.id;
            return (
              <div key={id} className="file-tab" data-current={selected}>
                <button
                  ref={selected ? tab : undefined}
                  role="tab"
                  aria-selected={selected}
                  title={f.path}
                  onClick={() => open(id)}
                  onMouseDown={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      close(id);
                    }
                  }}
                >
                  <Icon path={f.path} />
                  {files.some(
                    (other) =>
                      other.id !== id && other.path.split("/").at(-1) === leaf,
                  )
                    ? f.path
                    : leaf}
                </button>
                {(tabs.length > 1 || id !== main) && (
                  <button
                    title="Close tab"
                    aria-label={"Close " + f.path}
                    onClick={() => close(id)}
                  >
                    <X />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {!tree && (
          <button
            aria-label="New file"
            title="New file"
            onClick={() => edit("New file")}
          >
            <FilePlus2 />
          </button>
        )}
      </div>
      <dialog ref={dialog} aria-label={action.title}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const { file, title } = action;
            if (
              file &&
              !files.some((f) => f.id === file.id && f.path === file.path)
            )
              return setError("This file was changed by a collaborator.");
            if (title === "Delete file" && file) {
              project.remove(file.id);
              close(file.id);
            } else
              try {
                const path = input.current!.value.trim();
                const id = project.save(path, file?.id);
                fold(folded.filter((p) => !path.startsWith(p)));
                open(id);
              } catch (e) {
                return setError((e as Error).message);
              }
            dialog.current?.close();
          }}
        >
          <h2>
            {action.title}
            <button
              type="button"
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </h2>
          {action.title === "Delete file" ? (
            <p>
              Delete <strong>{action.file?.path}</strong> for everyone in this
              room? This cannot be undone.
            </p>
          ) : (
            <>
              <label className="field">
                File path
                <input
                  ref={input}
                  required
                  maxLength={180}
                  placeholder={
                    "lib/helper." + project.entry.path.split(".").pop()
                  }
                />
              </label>
              <p>
                Use / to create folders. Run starts from {project.entry.path}.
              </p>
            </>
          )}
          {error && <span role="alert">{error}</span>}
          <button className="primary">
            {action.title === "Delete file"
              ? "Delete"
              : action.file
                ? "Rename"
                : "Create file"}
          </button>
        </form>
      </dialog>
    </>
  );
}
