import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, X, Film, Play, Pen, Eraser, Undo2, Trash2 } from "lucide-react";
import { getEmbedUrl, type SlideVideo } from "@/lib/presentation-videos";

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

// Stift-Anmerkungen: Striche in relativen Koordinaten (0–1), damit sie bei jeder Grösse stimmen.
type Stroke = { color: string; width: number; pts: [number, number][] };
const INK_COLORS = ["#e11d48", "#1d4ed8", "#111827", "#16a34a"];
const ERASE_RADIUS = 0.025;

type Props = {
  url: string;
  title: string;
  onClose: () => void;
  videos?: SlideVideo[];
  /** Wechsel in den Google-Player (nur wenn der Eintrag einen Google-Link hat) */
  onSwitchToGoogle?: () => void;
  /** Löst einen Storage-Pfad in eine abspielbare URL auf */
  resolveVideoSrc?: (path: string) => Promise<string | null>;
};

const PresentationViewer = ({ url, title, onClose, videos = [], resolveVideoSrc, onSwitchToGoogle }: Props) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const docRef = useRef<any>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const inkRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Map<number, Stroke[]>>(new Map());
  const currentRef = useRef<Stroke | null>(null);
  const [penOn, setPenOn] = useState(false);
  const [eraser, setEraser] = useState(false);
  const [color, setColor] = useState(INK_COLORS[0]);
  const [, setInkVersion] = useState(0);
  const [playing, setPlaying] = useState<{ src: string; title: string; embed: boolean } | null>(null);

  const slideVideos = useMemo(() => videos.filter((v) => v.slide === page), [videos, page]);

  const openVideo = async (v: SlideVideo) => {
    if (v.url) {
      const embed = getEmbedUrl(v.url);
      setPlaying({ src: embed ?? v.url, title: v.title ?? "Video", embed: !!embed });
      return;
    }
    if (v.path && resolveVideoSrc) {
      const src = await resolveVideoSrc(v.path);
      if (src) setPlaying({ src, title: v.title ?? "Video", embed: false });
    }
  };


  useEffect(() => {
    let cancelled = false;
    const task = pdfjsLib.getDocument({ url });
    task.promise
      .then((doc) => {
        if (cancelled) return;
        docRef.current = doc;
        setTotal(doc.numPages);
        setPage(1);
      })
      .catch((e) => setError(e?.message ?? "PDF konnte nicht geladen werden"));
    return () => {
      cancelled = true;
      task.destroy?.();
    };
  }, [url]);

  const render = useCallback(async () => {
    const doc = docRef.current;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!doc || !canvas || !container) return;
    const pdfPage = await doc.getPage(page);
    const base = pdfPage.getViewport({ scale: 1 });
    const scale = Math.min(
      container.clientWidth / base.width,
      container.clientHeight / base.height,
    );
    const viewport = pdfPage.getViewport({ scale: scale * (window.devicePixelRatio || 1) });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    canvas.style.width = `${base.width * scale}px`;
    canvas.style.height = `${base.height * scale}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    await pdfPage.render({ canvasContext: ctx, viewport }).promise;
  }, [page]);

  useEffect(() => {
    render();
    const onResize = () => render();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [render, total]);

  const redrawInk = useCallback(() => {
    const cv = inkRef.current;
    const base = canvasRef.current;
    if (!cv || !base) return;
    const w = parseFloat(base.style.width) || 0;
    const h = parseFloat(base.style.height) || 0;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const list = [...(strokesRef.current.get(page) ?? []), ...(currentRef.current ? [currentRef.current] : [])];
    for (const st of list) {
      ctx.strokeStyle = st.color;
      ctx.lineWidth = st.width * dpr;
      ctx.beginPath();
      st.pts.forEach(([x, y], i) => {
        const px = x * cv.width;
        const py = y * cv.height;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      if (st.pts.length === 1) ctx.lineTo(st.pts[0][0] * cv.width + 0.1, st.pts[0][1] * cv.height);
      ctx.stroke();
    }
  }, [page]);

  // Nach jedem Neuzeichnen der Folie auch die Anmerkungen neu zeichnen
  useEffect(() => {
    const t = window.setTimeout(redrawInk, 60);
    const onResize = () => window.setTimeout(redrawInk, 120);
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("resize", onResize);
    };
  }, [redrawInk, total, page]);

  const relPoint = (e: React.PointerEvent): [number, number] => {
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };

  const eraseAt = (pt: [number, number]) => {
    const list = strokesRef.current.get(page) ?? [];
    const kept = list.filter((st) => !st.pts.some(([x, y]) => Math.hypot(x - pt[0], y - pt[1]) < ERASE_RADIUS));
    if (kept.length !== list.length) {
      strokesRef.current.set(page, kept);
      redrawInk();
      setInkVersion((v) => v + 1);
    }
  };

  const onInkDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = relPoint(e);
    if (eraser) {
      currentRef.current = { color: "", width: 0, pts: [pt] };
      eraseAt(pt);
      return;
    }
    const w = e.pointerType === "pen" && e.pressure > 0 ? 2 + e.pressure * 3 : 3;
    currentRef.current = { color, width: w, pts: [pt] };
    redrawInk();
  };
  const onInkMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cur = currentRef.current;
    if (!cur) return;
    const pt = relPoint(e);
    if (eraser) { eraseAt(pt); return; }
    cur.pts.push(pt);
    redrawInk();
  };
  const onInkUp = () => {
    const cur = currentRef.current;
    currentRef.current = null;
    if (cur && !eraser && cur.pts.length > 0) {
      const list = strokesRef.current.get(page) ?? [];
      strokesRef.current.set(page, [...list, cur]);
      setInkVersion((v) => v + 1);
    }
    redrawInk();
  };
  const undoInk = () => {
    const list = strokesRef.current.get(page) ?? [];
    strokesRef.current.set(page, list.slice(0, -1));
    redrawInk();
    setInkVersion((v) => v + 1);
  };
  const clearInk = () => {
    strokesRef.current.set(page, []);
    redrawInk();
    setInkVersion((v) => v + 1);
  };
  const hasInk = (strokesRef.current.get(page) ?? []).length > 0;

  const next = useCallback(() => setPage((p) => Math.min(p + 1, total || 1)), [total]);
  const prev = useCallback(() => setPage((p) => Math.max(p - 1, 1)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (playing) {
        if (e.key === "Escape") { e.preventDefault(); setPlaying(null); }
        return;
      }
      if (e.key === "p" || e.key === "P") { e.preventDefault(); setPenOn((v) => !v); return; }
      if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") { e.preventDefault(); next(); }
      if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); prev(); }
      if (e.key === "Escape" && !document.fullscreenElement) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, onClose, playing]);


  useEffect(() => {
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    const el = containerRef.current?.parentElement;
    if (!el) return;
    if (document.fullscreenElement) await document.exitFullscreen();
    else await el.requestFullscreen?.();
  };

  return (
    <div className="fixed inset-0 z-50 bg-background/98 backdrop-blur flex flex-col">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border">
        <span className="font-heading font-bold truncate">{title}</span>
        <div className="flex items-center gap-2">
          <span className="font-body text-sm text-muted-foreground whitespace-nowrap">
            {total ? `${page} / ${total}` : "…"}
          </span>
          {onSwitchToGoogle && (
            <Button variant="outline" size="sm" onClick={onSwitchToGoogle} className="font-body" title="Mit Animationen im Google-Player öffnen">
              Google-Player
            </Button>
          )}
          <Button variant="outline" size="icon" onClick={toggleFullscreen} aria-label="Vollbild">
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </Button>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Schliessen">
            <X className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <div ref={containerRef} className="flex-1 min-h-0 flex items-center justify-center p-2 bg-muted/40 relative">
        {error ? (
          <p className="font-body text-destructive text-center px-6">{error}</p>
        ) : (
          <div className="relative">
            <canvas ref={canvasRef} className="shadow-elegant block" style={{ borderRadius: "3px" }} />
            <canvas
              ref={inkRef}
              aria-label="Stift-Ebene"
              className="absolute inset-0"
              style={{
                borderRadius: "3px",
                touchAction: penOn ? "none" : "auto",
                pointerEvents: penOn ? "auto" : "none",
                cursor: penOn ? (eraser ? "cell" : "crosshair") : "default",
              }}
              onPointerDown={onInkDown}
              onPointerMove={onInkMove}
              onPointerUp={onInkUp}
              onPointerCancel={onInkUp}
            />
          </div>
        )}

        {!playing && slideVideos.length > 0 && (
          <div className="absolute inset-0 flex flex-wrap items-center justify-center gap-6 p-6 pointer-events-none">
            {slideVideos.map((v, i) => (
              <button
                key={i}
                type="button"
                onClick={() => openVideo(v)}
                aria-label={`Video abspielen: ${v.title || `Video ${i + 1}`}`}
                className="pointer-events-auto group flex flex-col items-center gap-3 rounded-2xl bg-card/90 backdrop-blur border border-border shadow-soft px-10 py-8 transition-transform hover:scale-[1.03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              >
                <span className="flex items-center justify-center w-20 h-20 rounded-full bg-primary text-primary-foreground shadow-soft">
                  <Play className="w-9 h-9 ml-1" fill="currentColor" />
                </span>
                <span className="font-heading font-bold text-lg text-foreground">{v.title || `Video ${i + 1}`}</span>
                <span className="font-body text-sm text-muted-foreground">Zum Abspielen anklicken</span>
              </button>
            ))}
          </div>
        )}

        {!playing && slideVideos.length > 0 && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-wrap justify-center gap-2 px-3">
            {slideVideos.map((v, i) => (
              <Button key={i} size="sm" onClick={() => openVideo(v)} className="font-body sheen shadow-elegant">
                <Film className="w-4 h-4 mr-1" /> {v.title || `Video ${i + 1}`}
              </Button>
            ))}
          </div>
        )}

        {playing && (
          <div className="absolute inset-0 bg-black flex flex-col">
            <div className="flex items-center justify-between gap-3 px-4 py-2">
              <span className="font-heading font-bold text-white truncate">{playing.title}</span>
              <div className="flex items-center gap-2">
                {page < total && (
                  <Button size="sm" onClick={() => { setPlaying(null); next(); }} className="font-body">
                    Weiter zur nächsten Folie <ChevronRight className="w-4 h-4 ml-1" />
                  </Button>
                )}
                <Button variant="ghost" size="icon" onClick={() => setPlaying(null)} aria-label="Video schliessen">
                  <X className="w-4 h-4 text-white" />
                </Button>
              </div>
            </div>
            <div className="flex-1 min-h-0 flex items-center justify-center">
              {playing.embed ? (
                <iframe
                  src={playing.src}
                  title={playing.title}
                  className="w-full h-full"
                  allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen"
                  allowFullScreen
                />
              ) : (
                <video
                  src={playing.src}
                  controls
                  autoPlay
                  className="max-w-full max-h-full"
                  onEnded={() => { setPlaying(null); if (page < total) next(); }}
                />
              )}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3 px-4 py-3 border-t border-border">
        <Button
          variant={penOn ? "default" : "outline"}
          onClick={() => { setPenOn((v) => !v); setEraser(false); }}
          className="font-body"
          aria-pressed={penOn}
          title="Stift ein/aus (Taste P)"
        >
          <Pen className="w-4 h-4 mr-1" /> Stift
        </Button>
        {penOn && (
          <>
            {INK_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Farbe ${c}`}
                onClick={() => { setColor(c); setEraser(false); }}
                className="w-8 h-8 rounded-full border-2 border-border"
                style={{ backgroundColor: c, outline: !eraser && color === c ? "2px solid hsl(var(--primary))" : "none", outlineOffset: 2 }}
              />
            ))}
            <Button variant={eraser ? "default" : "outline"} size="icon" onClick={() => setEraser((v) => !v)} aria-label="Radierer" aria-pressed={eraser}>
              <Eraser className="w-4 h-4" />
            </Button>
            <Button variant="outline" size="icon" onClick={undoInk} disabled={!hasInk} aria-label="Letzten Strich rückgängig">
              <Undo2 className="w-4 h-4" />
            </Button>
            <Button variant="outline" size="icon" onClick={clearInk} disabled={!hasInk} aria-label="Folie löschen">
              <Trash2 className="w-4 h-4" />
            </Button>
          </>
        )}
        <Button variant="outline" onClick={prev} disabled={page <= 1} className="font-body">
          <ChevronLeft className="w-4 h-4 mr-1" /> Zurück
        </Button>
        <Button onClick={next} disabled={!total || page >= total} className="font-body">
          Weiter <ChevronRight className="w-4 h-4 ml-1" />
        </Button>
      </div>
    </div>
  );
};

export default PresentationViewer;

