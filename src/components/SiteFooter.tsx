import { Link } from "react-router-dom";
import { UserCircle2 } from "lucide-react";
import { useSiteContent } from "@/hooks/useSiteContent";

const SiteFooter = () => {
  const { content } = useSiteContent();
  return (
    <footer className="border-t border-border bg-card pt-12 pb-10">
      <div className="max-w-6xl mx-auto px-6 text-center text-sm text-muted-foreground font-body">
        <div className="flex items-center justify-center flex-wrap gap-x-8 gap-y-3 pb-8">
          <Link to="/" className="font-medium text-foreground/80 hover:text-primary transition-colors">Start</Link>
          <span aria-hidden="true" className="hidden">·</span>
          <Link to="/kurstermine/" className="font-medium text-foreground/80 hover:text-primary transition-colors">Kurstermine</Link>
          <span aria-hidden="true" className="hidden">·</span>
          <Link to="/angebote/" className="font-medium text-foreground/80 hover:text-primary transition-colors">Angebote</Link>
          <span aria-hidden="true" className="hidden">·</span>
          <Link to="/kontakt/" className="font-medium text-foreground/80 hover:text-primary transition-colors">Kontakt</Link>
          <span aria-hidden="true" className="hidden">·</span>
          <Link to="/fuer-fahrlehrer/" className="font-medium text-foreground/80 hover:text-primary transition-colors">Für Fahrlehrer</Link>
          <span aria-hidden="true" className="hidden">·</span>
          <Link to="/impressum/" className="font-medium text-foreground/80 hover:text-primary transition-colors">Impressum</Link>
          <span aria-hidden="true" className="hidden">·</span>
          <Link to="/datenschutz/" className="font-medium text-foreground/80 hover:text-primary transition-colors">Datenschutz</Link>
          <span aria-hidden="true" className="hidden">·</span>
          <Link to="/agb/" className="font-medium text-foreground/80 hover:text-primary transition-colors">AGB</Link>
          <span aria-hidden="true" className="hidden">·</span>
          <Link to="/admin/login" rel="nofollow" aria-label="Admin Login" title="Admin Login" className="inline-flex items-center text-muted-foreground/60 hover:text-primary transition-colors">
            <UserCircle2 className="w-4 h-4" />
          </Link>
        </div>
        <div className="border-t border-border pt-6 text-xs">{content.footer.copyright}</div>
      </div>
    </footer>
  );
};

export default SiteFooter;
