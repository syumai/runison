// Run only the snapshot explicitly executed by this browser. Keep the frame
// opaque (never add allow-same-origin) and disallow external subresources.
const policy =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'";
const prefix = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer">`;

export function Preview({ html, visible }: { html: string; visible: boolean }) {
  return (
    <iframe
      hidden={!visible}
      id="preview"
      title="HTML preview"
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      srcDoc={prefix + html}
    />
  );
}
