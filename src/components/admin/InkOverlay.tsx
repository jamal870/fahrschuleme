import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Pen, Eraser, Undo2, Trash2 } from "lucide-react";

// Stift-Ebene über einem eingebetteten Player (Google Slides / PowerPoint Online).
// Der Player ist ein fremdes iframe: wir sehen nicht, welche Folie gerade läuft.
// Darum gibt es eine Zeichenebene, die man mit «Löschen» selbst leert.
type Stroke = { color: string; width: number; pts: [number, number][] };
const INK_COLORS = ["#e11d48", "#1d4ed8", "#111827", "#16a34a"];
const ERASE_RADIUS = 0.025;

/** `leading`: zusätzliche Knöpfe, die links vom Stift in derselben Leiste stehen (z. B. Video-Knöpfe) */
const InkOverlay = ({ leading }: { leading?: ReactNode }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const current = useRef<Stroke | null>(null);
  const [penOn, setPenOn] = useState(false);
  const [eraser, setEraser] = useState(false);
  const [color, setColor] = useState(INK_COLORS[0]);
  const [, bump] = useState(0);

  const redraw = useCallback(() => {
    const cv = cvRef.current;
    const wrap = wrapRef.current;
    if (!cv || !wrap) return;
    const dpr = window.devicePixelRatio || 1;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const st of [...strokes.current, ...(current.current ? [current.current] : [])]) {
      ctx.strokeStyle = st.color;
      ctx.lineWidth = st.width * dpr;
      ctx.beginPath();
      st.pts.forEach(([x, y], i) => {
        if (i === 0) ctx.moveTo(x * cv.width, y * cv.height);
        else ctx.lineTo(x * cv.width, y * cv.height);
      });
      if (st.pts.length === 1) ctx.lineTo(st.pts[0][0] * cv.width + 0.1, st.pts[0][1] * cv.height);
      ctx.stroke();
    }
  }, []);

  useEffect(() => {
    redraw();
    window.addEventListener("resize", redraw);
    return () => window.removeEventListener("resize", redraw);
  }, [redraw]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "p" || e.key === "P") setPenOn((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const rel = (e: React.PointerEvent): [number, number] => {
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  const eraseAt = (pt: [number, number]) => {
    const kept = strokes.current.filter((s) => !s.pts.some(([x, y]) => Math.hypot(x - pt[0], y - pt[1]) < ERASE_RADIUS));
    if (kept.length !== strokes.current.length) {
      strokes.current = kept;
      redraw();
      bump((v) => v + 1);
    }
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = rel(e);
    if (eraser) {
      current.current = { color: "", width: 0, pts: [pt] };
      eraseAt(pt);
      return;
    }
    const w = e.pointerType === "pen" && e.pressure > 0 ? 2 + e.pressure * 3 : 3;
    current.current = { color, width: w, pts: [pt] };
    redraw();
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!current.current) return;
    const pt = rel(e);
    if (eraser) return eraseAt(pt);
    current.current.pts.push(pt);
    redraw();
  };
  const up = () => {
    const cur = current.current;
    current.current = null;
    if (cur && !eraser && cur.pts.length > 0) {
      strokes.current = [...strokes.current, cur];
      bump((v) => v + 1);
    }
    redraw();
  };
  const hasInk = strokes.current.length > 0;

  return (
    <div ref={wrapRef} className="absolute inset-0 pointer-events-none">
      <canvas
        ref={cvRef}
        aria-label="Stift-Ebene"
        className="absolute inset-0 w-full h-full"
        style={{
          pointerEvents: penOn ? "auto" : "none",
          touchAction: penOn ? "none" : "auto",
          cursor: penOn ? (eraser ? "cell" : "crosshair") : "default",
        }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />
      <div className="absolute top-3 right-3 flex flex-wrap items-center justify-end gap-2 pointer-events-auto bg-card/90 backdrop-blur border border-border rounded-xl px-2 py-2 max-w-[calc(100%-1.5rem)]">
        {leading}
        <Button
          size="sm"
          variant={penOn ? "default" : "outline"}
          onClick={() => { setPenOn((v) => !v); setEraser(false); }}
          aria-pressed={penOn}
          title="Stift ein/aus (Taste P). Bei ausgeschaltetem Stift bedienst du die Präsentation normal."
          className="font-body"
        >
          <Pen className="w-4 h-4 mr-1" /> {penOn ? "Stift an" : "Stift"}
        </Button>
        {penOn && (
          <>
            {INK_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Farbe ${c}`}
                onClick={() => { setColor(c); setEraser(false); }}
                className="w-7 h-7 rounded-full border-2 border-border"
                style={{ backgroundColor: c, outline: !eraser && color === c ? "2px solid hsl(var(--primary))" : "none", outlineOffset: 2 }}
              />
            ))}
            <Button size="icon" variant={eraser ? "default" : "outline"} onClick={() => setEraser((v) => !v)} aria-label="Radierer" aria-pressed={eraser}>
              <Eraser className="w-4 h-4" />
            </Button>
            <Button size="icon" variant="outline" disabled={!hasInk} aria-label="Letzten Strich rückgängig" onClick={() => { strokes.current = strokes.current.slice(0, -1); redraw(); bump((v) => v + 1); }}>
              <Undo2 className="w-4 h-4" />
            </Button>
            <Button size="icon" variant="outline" disabled={!hasInk} aria-label="Alles löschen" onClick={() => { strokes.current = []; redraw(); bump((v) => v + 1); }}>
              <Trash2 className="w-4 h-4" />
            </Button>
          </>
        )}
      </div>
    </div>
  );
};

export default InkOverlay;
