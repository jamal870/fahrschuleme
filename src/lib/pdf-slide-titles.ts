import * as pdfjsLib from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export type SlideTitle = { page: number; title: string };

/**
 * Liest je PDF-Seite den Folientitel: der grösste Text auf der Seite (bei gleicher Grösse
 * von oben nach unten zusammengesetzt). Seiten ohne Text bekommen einen leeren Titel.
 */
export async function loadSlideTitles(url: string): Promise<SlideTitle[]> {
  const task = pdfjsLib.getDocument({ url });
  try {
    const doc = await task.promise;
    const out: SlideTitle[] = [];
    for (let page = 1; page <= doc.numPages; page++) {
      const p = await doc.getPage(page);
      const content = await p.getTextContent();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const items = (content.items as any[]).filter((it) => typeof it.str === "string" && it.str.trim());
      if (!items.length) {
        out.push({ page, title: "" });
        continue;
      }
      const size = (it: { transform: number[] }) => Math.abs(it.transform[3]) || Math.abs(it.transform[0]);
      const max = Math.max(...items.map(size));
      const big = items
        .filter((it) => size(it) >= max * 0.9)
        .sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4]);
      out.push({ page, title: big.map((it) => it.str.trim()).join(" ").replace(/\s+/g, " ").slice(0, 90) });
    }
    // Leere Seiten (z. B. Video-Folien ohne Text): Kontext «nach: <vorheriger Titel>» ergänzen
    let last = "";
    for (const t of out) {
      if (t.title) last = t.title;
      else t.title = last ? `(ohne Text, nach: ${last})` : "(ohne Text)";
    }
    return out;
  } finally {
    task.destroy?.();
  }
}
