import { chromium } from "playwright";
import { fileURLToPath } from "node:url";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
  });
  await page.goto(new URL("./og.html", import.meta.url).href);
  await page.evaluate(async () => {
    await Promise.all([...document.images].map((image) => image.decode()));
    await Promise.all([...document.fonts].map((font) => font.load()));
    await document.fonts.ready;
  });
  await page.screenshot({
    path: fileURLToPath(new URL("../public/og.png", import.meta.url)),
  });
} finally {
  await browser.close();
}
