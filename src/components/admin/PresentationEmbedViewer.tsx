import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { X, ExternalLink } from "lucide-react";
import InkOverlay from "./InkOverlay";

type Props = {
  url: string;
  title: string;
  onClose: () => void;
  /** Zurück zur PDF-Ansicht (Stift + Video-Knöpfe), falls eine PDF-Version vorhanden ist */
  onSwitchToPdf?: () => void;
};

/**
 * Vollbild-Anzeige einer Google-Präsentation im Original-Player:
 * Animationen, Übergänge und eingebettete Videos funktionieren 1:1.
 */
const PresentationEmbedViewer = ({ url, title, onClose, onSwitchToPdf }: Props) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 bg-background flex flex-col">
      <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-border">
        <h2 className="font-heading font-bold truncate">{title}</h2>
        <div className="flex items-center gap-2">
          {onSwitchToPdf && (
            <Button size="sm" variant="outline" className="font-body" onClick={onSwitchToPdf} title="PDF-Ansicht mit Video-Knöpfen">
              PDF-Ansicht
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            className="font-body"
            onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
          >
            <ExternalLink className="w-4 h-4 mr-1" /> Neuer Tab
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
        <InkOverlay />
      </div>
    </div>
  );
};

export default PresentationEmbedViewer;
