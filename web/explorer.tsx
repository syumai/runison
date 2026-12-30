import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import { readDrop } from "./drop-files.ts";
import type { DroppedFile, Project, SourceFile } from "./project.ts";

const widthKey = "runisonExplorerWidth";
export function Explorer({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState(window.innerWidth);
  const [width, setWidth] = useState(
    () => Number(localStorage.getItem(widthKey)) || null,
  );
  useEffect(() => {
    const observer = new ResizeObserver(([change]) =>
      setArea(change.contentRect.width),
    );
    observer.observe(box.current!.parentElement!);
    return () => observer.disconnect();
  }, []);
  const mobile = matchMedia("(max-width: 700px)").matches;
  const max = Math.max(
    140,
    Math.floor(mobile ? area * 0.88 : Math.min(600, area * 0.55)),
  );
  const clamp = (value: number) =>
    Math.max(140, Math.min(max, Math.round(value)));
  const current = clamp(
    width ??
      (mobile ? 275 : Math.max(168, Math.min(245, window.innerWidth * 0.18))),
  );
  function resize(value: number | null) {
    if (value === null) {
      localStorage.removeItem(widthKey);
      setWidth(null);
    } else {
      const next = clamp(value);
      setWidth(next);
      localStorage.setItem(widthKey, String(next));
    }
  }
  return (
    <div className="explorer" ref={box} style={{ width: current }}>
      {children}
      <div
        role="separator"
        aria-label="Resize explorer"
        aria-orientation="vertical"
        aria-valuenow={current}
        aria-valuemin={140}
        aria-valuemax={max}
        tabIndex={0}
        title="Drag to resize · Double-click to reset"
        className="explorer-grip"
        onPointerDown={(e) => {
          if (e.button === 0) e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            resize(e.clientX - box.current!.getBoundingClientRect().left);
        }}
        onDoubleClick={() => resize(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") resize(current - 16);
          else if (e.key === "ArrowRight") resize(current + 16);
          else if (e.key === "Home") resize(140);
          else if (e.key === "End") resize(max);
          else if (e.key === "Enter") resize(null);
          else return;
          e.preventDefault();
        }}
      />
    </div>
  );
}

const dragType = "application/x-runison-path";
function destination(event: DragEvent) {
  return (
    (event.target as Element).closest<HTMLElement>("[data-dir]")?.dataset.dir ??
    ""
  );
}
export function useExplorerDrop(
  project: Project,
  files: SourceFile[],
  reveal: (dir: string, id?: string) => void,
) {
  const source = useRef<{ path: string; files: SourceFile[] } | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [review, setReview] = useState<{
    items: DroppedFile[];
    skipped: number;
    dir: string;
  }>();
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(new Set<number>());
  const dialog = useRef<HTMLDialogElement>(null);
  const reset = () => {
    source.current = null;
    setTarget(null);
  };
  function draggable(path: string) {
    return {
      draggable: true,
      onDragStart(event: DragEvent) {
        source.current = { path, files };
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData(dragType, path);
      },
      onDragEnd: reset,
    };
  }
  const events = {
    onDragOver(event: DragEvent) {
      const internal =
        source.current && event.dataTransfer.types.includes(dragType);
      if (!internal && !event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = internal ? "move" : "copy";
      setTarget(destination(event));
    },
    onDragLeave(event: DragEvent) {
      if (
        !(event.relatedTarget instanceof Node) ||
        !event.currentTarget.contains(event.relatedTarget)
      )
        setTarget(null);
    },
    async onDrop(event: DragEvent) {
      event.preventDefault();
      const dir = destination(event);
      const drag = source.current;
      reset();
      if (busy) return;
      setError("");
      try {
        if (drag && event.dataTransfer.types.includes(dragType)) {
          project.move(drag.path, dir, drag.files);
          reveal(dir);
          return;
        }
        if (!event.dataTransfer.types.includes("Files")) return;
        setBusy(true);
        const { results, skipped } = await readDrop(event.dataTransfer, dir);
        if (!dialog.current) return;
        const items = project.review(results);
        setSelected(
          new Set(items.flatMap((item, i) => (item.previous ? [] : [i]))),
        );
        setReview({ items, skipped, dir });
        dialog.current.showModal();
      } catch (e) {
        setError((e as Error).message);
        dialog.current?.showModal();
      } finally {
        setBusy(false);
      }
    },
  };
  const modal = (
    <dialog
      ref={dialog}
      aria-label={review ? "Import files" : "Explorer"}
      onClose={() => {
        setReview(undefined);
        setError("");
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (review) {
            try {
              const items = review.items.filter((_, i) => selected.has(i));
              if (!items.length) return;
              const ids = project.importFiles(items);
              reveal(review.dir, ids.length === 1 ? ids[0] : undefined);
            } catch (e) {
              setError((e as Error).message);
              return;
            }
          }
          dialog.current?.close();
        }}
      >
        <h2>
          {review ? "Import files" : "Explorer"}
          <button
            type="button"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </h2>
        {review && (
          <>
            <p>
              Anyone with the room link can read and edit these files. Check for
              secrets before importing.
            </p>
            <div className="import-list">
              {review.items.map(({ path, previous }, i) => (
                <label key={i} className="check-row">
                  <input
                    type="checkbox"
                    checked={selected.has(i)}
                    onChange={(e) => {
                      const next = new Set(selected);
                      if (e.target.checked) next.add(i);
                      else next.delete(i);
                      setSelected(next);
                    }}
                  />
                  <span>{path}</span>
                  {previous && <strong>Replace</strong>}
                </label>
              ))}
            </div>
            <p>
              Hidden files and node_modules are excluded.{" "}
              {review.skipped > 0 &&
                `Skipped ${review.skipped} binary or non-UTF-8 ${review.skipped === 1 ? "file" : "files"}.`}
            </p>
          </>
        )}
        {error && <span role="alert">{error}</span>}
        <button className="primary" disabled={!!review && !selected.size}>
          {review
            ? `Import ${selected.size} ${selected.size === 1 ? "file" : "files"}`
            : "OK"}
        </button>
      </form>
    </dialog>
  );
  return { events, draggable, target, modal, busy };
}
