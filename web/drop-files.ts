async function* walk(
  entry: FileSystemEntry,
  dir = "",
): AsyncGenerator<{ path: string; file: File }> {
  if (ignore(entry.name)) return;
  const path = dir + entry.name;
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) =>
      (entry as FileSystemFileEntry).file(resolve, reject),
    );
    yield { path, file };
  } else if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    while (true) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
        reader.readEntries(resolve, reject),
      );
      if (!batch.length) return;
      for (const child of batch) yield* walk(child, path + "/");
    }
  }
}
function ignore(name: string) {
  return name.startsWith(".") || name === "node_modules";
}

export async function readDrop(data: DataTransfer, dir: string) {
  // The browser only exposes the original drag data during the drop event.
  const items = Array.from(data.items)
    .filter((item) => item.kind === "file")
    .map((item) => ({
      entry: item.webkitGetAsEntry?.(),
      file: item.getAsFile(),
    }));
  if (!items.length)
    for (const file of Array.from(data.files))
      items.push({ entry: null, file });
  const results: { path: string; content: string }[] = [];
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0,
    skipped = 0;
  async function add(path: string, file: File) {
    if (path.split("/").some(ignore)) return;
    if (results.length >= 200 || bytes + file.size > 1024 * 1024)
      throw new Error("Drop up to 200 files and 1 MiB at a time.");
    const data = await file.arrayBuffer();
    let content;
    try {
      content = decoder.decode(data);
    } catch {
      skipped++;
      return;
    }
    if (/[\x00-\x08\x0e-\x1f]/.test(content)) {
      skipped++;
      return;
    }
    bytes += file.size;
    results.push({ path: dir + path, content });
  }
  for (const { entry, file } of items) {
    if (entry)
      for await (const child of walk(entry)) await add(child.path, child.file);
    else if (file) await add(file.webkitRelativePath || file.name, file);
  }
  if (!results.length)
    throw new Error(
      "No UTF-8 text files found. Hidden files and node_modules are excluded.",
    );
  results.sort((a, b) => a.path.localeCompare(b.path));
  return { results, skipped };
}
