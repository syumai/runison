export function OpeningMessage() {
  return (
    <div className="room-opening" role="status">
      Opening room…
    </div>
  );
}

export function RoomLoading() {
  return (
    <main className="workspace" aria-busy="true">
      <div className="editor-bar" />
      <OpeningMessage />
      <div className="output" />
      <footer className="status" />
    </main>
  );
}
