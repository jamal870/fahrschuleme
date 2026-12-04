import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import {
  LogOut, Globe, Menu, CalendarDays, ClipboardCheck, Camera, Ticket, Wallet, Users, UserRound, Tag, FileText,
  Presentation, Mail, Bot, KeyRound, Info, type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import AdminCourseDates from "@/components/admin/AdminCourseDates";
import AdminAttendanceArchive from "@/components/admin/AdminAttendanceArchive";
import AdminBookings from "@/components/admin/AdminBookings";
import AdminParticipants from "@/components/admin/AdminParticipants";

import AdminTeam from "@/components/admin/AdminTeam";
import AdminPhotoImport from "@/components/admin/AdminPhotoImport";
import AdminPromotions from "@/components/admin/AdminPromotions";
import AdminEmailSettings from "@/components/admin/AdminEmailSettings";
import AdminContent from "@/components/admin/AdminContent";
import AdminAssistant from "@/components/admin/AdminAssistant";
import AdminAiSettings from "@/components/admin/AdminAiSettings";
import AdminPresentations from "@/components/admin/AdminPresentations";
import AdminFinance from "@/components/admin/AdminFinance";

import BrandLogo from "@/components/BrandLogo";
import ChangePasswordDialog from "@/components/admin/ChangePasswordDialog";
import AdminErrorBoundary from "@/components/admin/AdminErrorBoundary";

interface NavItem { value: string; label: string; desc: string; icon: LucideIcon }
// Navigation in der Seitenleiste (gleiche Bereiche wie vorher, nur übersichtlich gruppiert)
const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Kurse", items: [
    { value: "courses", label: "Kurstermine", icon: CalendarDays, desc: "Kurstermine anlegen und bearbeiten, Teilnehmer und Anwesenheit pro Termin." },
    { value: "attendance", label: "Anwesenheitslisten", icon: ClipboardCheck, desc: "Archiv aller Anwesenheitslisten nach Kurs, durchsuchbar nach Schüler." },
    { value: "photo", label: "Foto-Planung", icon: Camera, desc: "Kurstermine aus einem Foto der Planung importieren." },
  ] },
  { group: "Buchungen & Geld", items: [
    { value: "bookings", label: "Buchungen", icon: Ticket, desc: "Alle Buchungen ansehen, bestätigen, stornieren und Zahlungen erfassen." },
    { value: "finance", label: "Finanzen", icon: Wallet, desc: "Einnahmen und offene Zahlungen im Überblick." },
    { value: "participants", label: "Teilnehmer", icon: Users, desc: "Teilnehmer verwalten und Bestätigungen erneut senden." },
  ] },
  { group: "Webseite", items: [
    { value: "team", label: "Team", icon: UserRound, desc: "Fahrlehrer und Team auf der Webseite pflegen." },
    { value: "promotions", label: "Aktionen", icon: Tag, desc: "Aktionen und Aktionspreise festlegen." },
    { value: "content", label: "Inhalte & Preise", icon: FileText, desc: "Texte, Preise und Inhalte der Webseite bearbeiten." },
    { value: "presentations", label: "Präsentationen", icon: Presentation, desc: "Präsentationen und Videos verwalten." },
  ] },
  { group: "Kommunikation & KI", items: [
    { value: "emails", label: "E-Mails", icon: Mail, desc: "Texte und Einstellungen der automatischen E-Mails." },
    { value: "assistant", label: "KI-Assistent", icon: Bot, desc: "Der KI-Assistent für die Verwaltung." },
    { value: "ai-settings", label: "KI-Keys", icon: KeyRound, desc: "Zugangsschlüssel der KI-Anbieter verwalten." },
  ] },
];
const TAB_VALUES = NAV.flatMap((g) => g.items.map((i) => i.value));

const Admin = () => {
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  // Aktiver Bereich wird im URL-Hash gemerkt (Neuladen bleibt am selben Ort)
  const [tab, setTab] = useState<string>(() => {
    const h = typeof window !== "undefined" ? window.location.hash.replace("#", "") : "";
    return TAB_VALUES.includes(h) ? h : "courses";
  });
  const selectTab = (value: string) => {
    setTab(value);
    try { window.history.replaceState(null, "", `#${value}`); } catch { /* ignorieren */ }
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { navigate("/admin/login"); return; }

      const { data: roleData, error: roleError } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", session.user.id)
        .eq("role", "admin")
        .maybeSingle();

      let admin = !!roleData;
      let failed = false;

      if (roleError) {
        // Fallback: SECURITY-DEFINER-Funktion (funktioniert auch ohne Tabellen-Leserecht)
        const { data: rpcData, error: rpcError } = await supabase.rpc("has_role", {
          _user_id: session.user.id,
          _role: "admin",
        });
        if (rpcError) {
          failed = true;
          console.error("Rollenprüfung fehlgeschlagen:", roleError.message, rpcError.message);
        } else {
          admin = rpcData === true;
        }
      }

      if (failed) {
        setAccessError("Rollenprüfung fehlgeschlagen. Bitte versuchen Sie es erneut oder kontaktieren Sie den Support.");
      } else if (!admin) {
        setAccessError("Kein Admin-Zugriff. Ihr Konto besitzt nicht die erforderliche Admin-Rolle für den Bereich „Kurstermine“ und die Verwaltung.");
      } else {
        setIsAdmin(true);
      }
      setLoading(false);

    };
    checkAuth();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") navigate("/admin/login");
    });
    return () => subscription.unsubscribe();
  }, [navigate]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    toast.success("Abgemeldet");
  };

  if (loading) return <div className="admin-scope min-h-screen bg-background flex items-center justify-center text-muted-foreground font-body">Laden...</div>;

  if (accessError) {
    return (
      <div className="admin-scope min-h-screen bg-background flex items-center justify-center px-6">
        <div className="max-w-md w-full bg-card border-2 border-destructive p-8 text-center space-y-4" style={{ borderRadius: "3px" }}>
          <h1 className="font-heading font-bold text-2xl text-destructive">Zugriff verweigert</h1>
          <p className="font-body text-foreground">{accessError}</p>
          <div className="flex gap-2 justify-center pt-2">
            <Button variant="outline" onClick={() => navigate("/")} className="font-body">Zur Startseite</Button>
            <Button onClick={handleLogout} className="font-body">Abmelden</Button>
          </div>
        </div>
      </div>
    );
  }

  if (!isAdmin) return null;

  const current = NAV.flatMap((g) => g.items).find((i) => i.value === tab) ?? NAV[0].items[0];

  const NavList = ({ onPick }: { onPick?: () => void }) => (
    <nav className="space-y-3" aria-label="Admin-Navigation">
      {NAV.map((g, gi) => (
        <div key={g.group} className={gi > 0 ? "border-t border-border pt-3" : ""}>
          <p className="px-3 mb-1.5 text-base font-heading font-bold text-foreground">{g.group}</p>
          <ul className="space-y-0.5">
            {g.items.map((it) => {
              const active = it.value === tab;
              const Icon = it.icon;
              return (
                <li key={it.value}>
                  <button
                    type="button"
                    onClick={() => { selectTab(it.value); onPick?.(); }}
                    aria-current={active ? "page" : undefined}
                    className={`w-full flex items-center gap-3 rounded-md px-3 py-1.5 text-sm font-body text-left transition-colors ${
                      active ? "bg-section-alt text-foreground font-semibold ring-1 ring-border" : "text-muted-foreground hover:bg-section-alt hover:text-foreground"
                    }`}
                  >
                    <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? "text-primary" : ""}`} />
                    <span className="truncate">{it.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  const Footer = () => (
    <div className="space-y-1 border-t border-border pt-3">
      <Button variant="ghost" size="sm" onClick={() => navigate("/")} className="w-full justify-start font-body">
        <Globe className="w-4 h-4 mr-2" /> Zur Webseite
      </Button>
      <ChangePasswordDialog />
      <Button variant="ghost" size="sm" onClick={handleLogout} className="w-full justify-start font-body">
        <LogOut className="w-4 h-4 mr-2" /> Abmelden
      </Button>
    </div>
  );

  return (
    <div className="admin-scope min-h-screen bg-section-alt md:flex">
      {/* Seitenleiste (ab Tablet) */}
      <aside className="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:sticky md:top-0 md:h-screen bg-card border-r border-border">
        <div className="flex items-center gap-2 px-4 py-4">
          <BrandLogo imgClassName="h-14 w-auto" />
          <span className="text-xs bg-gradient-primary text-primary-foreground px-2.5 py-1 font-heading font-bold tracking-wide rounded-lg shadow-glow">Admin</span>
        </div>
        <div className="flex-1 overflow-y-auto px-2 py-2"><NavList /></div>
        <div className="px-2 pb-3"><Footer /></div>
      </aside>

      {/* Kopfzeile (Handy) */}
      <header className="md:hidden sticky top-0 z-40 flex items-center justify-between gap-2 border-b-2 border-primary bg-card px-4 py-3 shadow-soft">
        <div className="flex items-center gap-2 min-w-0">
          <BrandLogo imgClassName="h-8 w-auto" />
          <span className="text-xs bg-gradient-primary text-primary-foreground px-2 py-0.5 font-heading font-bold rounded-lg">Admin</span>
        </div>
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" size="sm" className="font-body"><Menu className="w-4 h-4 mr-1" /> Menü</Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 flex flex-col p-0">
            <SheetHeader className="px-4 pt-4"><SheetTitle className="font-heading">Admin</SheetTitle></SheetHeader>
            <div className="flex-1 overflow-y-auto px-2 py-2"><NavList onPick={() => setMenuOpen(false)} /></div>
            <div className="px-2 pb-3"><Footer /></div>
          </SheetContent>
        </Sheet>
      </header>

      <main className="min-w-0 flex-1 px-4 sm:px-8 py-6 md:py-8">
        <div className="max-w-6xl mx-auto">
          <div className="mb-6">
            <h1 className="font-heading font-bold text-2xl sm:text-3xl text-foreground">{current.label}</h1>
            <div className="mt-4 flex items-start gap-3 rounded-md border border-primary/30 bg-primary/10 px-4 py-3 max-w-4xl">
              <Info className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden />
              <p className="text-sm text-foreground font-body">{current.desc}</p>
            </div>
          </div>
          <Tabs value={tab} onValueChange={selectTab} className="space-y-6">
            <TabsContent value="courses"><AdminErrorBoundary label="Kurstermine"><AdminCourseDates /></AdminErrorBoundary></TabsContent>
            <TabsContent value="attendance"><AdminErrorBoundary label="Anwesenheitslisten"><AdminAttendanceArchive /></AdminErrorBoundary></TabsContent>
            <TabsContent value="photo"><AdminErrorBoundary label="Foto-Planung"><AdminPhotoImport /></AdminErrorBoundary></TabsContent>
            <TabsContent value="bookings"><AdminErrorBoundary label="Buchungen"><AdminBookings /></AdminErrorBoundary></TabsContent>
            <TabsContent value="finance"><AdminErrorBoundary label="Finanzen"><AdminFinance /></AdminErrorBoundary></TabsContent>
            <TabsContent value="participants"><AdminErrorBoundary label="Teilnehmer"><AdminParticipants /></AdminErrorBoundary></TabsContent>
            <TabsContent value="team"><AdminErrorBoundary label="Team"><AdminTeam /></AdminErrorBoundary></TabsContent>
            <TabsContent value="promotions"><AdminErrorBoundary label="Aktionen"><AdminPromotions /></AdminErrorBoundary></TabsContent>
            <TabsContent value="emails"><AdminErrorBoundary label="E-Mails"><AdminEmailSettings /></AdminErrorBoundary></TabsContent>
            <TabsContent value="content"><AdminErrorBoundary label="Inhalte & Preise"><AdminContent /></AdminErrorBoundary></TabsContent>
            <TabsContent value="assistant"><AdminErrorBoundary label="KI-Assistent"><AdminAssistant /></AdminErrorBoundary></TabsContent>
            <TabsContent value="ai-settings"><AdminErrorBoundary label="KI-Keys"><AdminAiSettings /></AdminErrorBoundary></TabsContent>
            <TabsContent value="presentations"><AdminErrorBoundary label="Präsentationen"><AdminPresentations /></AdminErrorBoundary></TabsContent>
          </Tabs>
        </div>
      </main>
    </div>
  );
};

export default Admin;
