import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { X, ExternalLink, Film, Play, Maximize2, Minimize2 } from "lucide-react";
import { getEmbedUrl, type SlideVideo } from "@/lib/presentation-videos";
import InkOverlay from "./InkOverlay";

type Props = {
  url: string;
  title: string;
  onClose: () => void;
  /** Zurück zur PDF-Ansicht (Stift + Video-Knöpfe), falls eine PDF-Version vorhanden ist */
  onSwitchToPdf?: () => void;
  /** Zugeordnete Videos: erscheinen als Abspiel-Knöpfe über dem Player */
  videos?: SlideVideo[];
  resolveVideoSrc?: (path: string) => Promise<string | null>;
};

/**
 * Vollbild-Anzeige einer Google-Präsentation im Original-Player:
 * Animationen, Übergänge und eingebettete Videos funktionieren 1:1.
 */
const PresentationEmbedViewer = ({ url, title, onClose, onSwitchToPdf, videos = [], resolveVideoSrc }: Props) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [playing, setPlaying] = useState<{ src: string; title: string; embed: boolean } | null>(null);

  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // Vollbild der ganzen Ansicht (mit Stift und Video-Knöpfen), nicht des fremden Players allein
  const toggleFullscreen = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await rootRef.current?.requestFullscreen?.();
  };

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
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (playing) setPlaying(null);
        else if (!document.fullscreenElement) onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose, playing]);

  return (
    <div ref={rootRef} className="fixed inset-0 z-50 bg-background flex flex-col">
      <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-border">
        <h2 className="font-heading font-bold truncate">{title}</h2>
        <div className="flex items-center gap-2">
          {onSwitchToPdf && (
            <Button size="sm" variant="outline" className="font-body" onClick={onSwitchToPdf} title="PDF-Ansicht mit Video-Knöpfen">
              PDF-Ansicht
            </Button>
          )}
          <Button size="sm" variant="outline" className="font-body" onClick={toggleFullscreen} title="Vollbild mit Stift und Video-Knöpfen">
            {isFullscreen ? <Minimize2 className="w-4 h-4 mr-1" /> : <Maximize2 className="w-4 h-4 mr-1" />}
            Vollbild
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="font-body"
            onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
            title="Nur Google, ohne Stift und Video-Knöpfe"
            aria-label="In neuem Tab öffnen (ohne Stift und Videos)"
          >
            <ExternalLink className="w-4 h-4" />
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose} className="font-body">
            <X className="w-4 h-4" />
          </Button>
        </div>
      </div>
      <div className="relative flex-1 min-h-0">
        <iframe
          src={url}
          title={title}
          className="absolute inset-0 w-full h-full border-0 bg-black"
          allow="autoplay; fullscreen; encrypted-media"
          allowFullScreen
        />
        <InkOverlay
          leading={
            !playing && videos.length > 0 ? (
              <>
                {[...videos].sort((a, b) => a.slide - b.slide).map((v, i) => (
                  <Button
                    key={i}
                    size="sm"
                    onClick={() => openVideo(v)}
                    className="font-body"
                    title={`Video Folie ${v.slide}${v.title ? `: ${v.title}` : ""}`}
                  >
                    <Play className="w-4 h-4 mr-1" fill="currentColor" />
                    {v.title || `Video ${i + 1}`}
                  </Button>
                ))}
              </>
            ) : null
          }
        />

        {playing && (
          <div className="absolute inset-0 z-20 bg-black flex flex-col">
            <div className="flex items-center justify-between gap-3 px-4 py-2">
              <span className="font-heading font-bold text-white truncate flex items-center gap-2">
                <Film className="w-4 h-4" /> {playing.title}
              </span>
              <Button size="sm" variant="secondary" onClick={() => setPlaying(null)} className="font-body">
                <X className="w-4 h-4 mr-1" /> Zurück zur Präsentation
              </Button>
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
                <video src={playing.src} controls autoPlay className="max-w-full max-h-full" onEnded={() => setPlaying(null)} />
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default PresentationEmbedViewer;
