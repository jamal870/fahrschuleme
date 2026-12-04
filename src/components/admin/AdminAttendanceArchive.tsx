import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FileDown, RefreshCw, Check, Archive, ChevronRight, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { backfillExpiredCourses, type BackfillResult } from "@/lib/attendance-backfill";
import { downloadPdf } from "@/lib/pdf-generator";
import { buildArchivePdf, isMissingTable, MIGRATION_ARCHIVE_HINT, type ArchiveRow } from "@/lib/attendance-archive";
import {
  buildIndividualListPdf, fetchDefaultSignature, individualListFileName, type IndividualList,
} from "@/lib/individual-attendance";

/** Ein Eintrag = ein Schüler an einem Kurstag */
interface Entry {
  key: string;
  section: Section;
  groupKey: string;
  groupTitle: string;
  date: string | null; // JJJJ-MM-TT
  kind: string;
  name: string;
  phone: string;
  time: string;
  location: string;
  present: boolean;
  signature: string | null;
  pdf: () => void;
}

type Section = "1" | "2" | "3" | "single";
const SECTIONS: { value: "all" | Section; label: string }[] = [
  { value: "all", label: "Alle" },
  { value: "1", label: "Teil 1" },
  { value: "2", label: "Teil 2" },
  { value: "3", label: "Teil 3" },
  { value: "single", label: "Einzeln" },
];
const PAGE_SIZE = 15;
const sectionOfPart = (part: number): Section => (part === 1 || part === 2 || part === 3 ? (String(part) as Section) : "1");

const toCh = (iso?: string | null) => {
  const m = (iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : "–";
};

/**
 * Archiv «Anwesenheitslisten»: alle Gruppenlisten (nach Abschluss/PDF-Export archiviert)
 * und alle Einzellisten an einem Ort, nach Datum sortiert, durchsuchbar nach Schüler.
 */
const AdminAttendanceArchive = () => {
  const [archive, setArchive] = useState<ArchiveRow[]>([]);
  const [individual, setIndividual] = useState<IndividualList[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [onlyPresent, setOnlyPresent] = useState(false);
  const [backfilling, setBackfilling] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [summary, setSummary] = useState<BackfillResult | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const miss: string[] = [];
    // Tabellen sind nicht in den generierten Typen -> bewusst untypisiert
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabase as any;
    const a = await db.from("attendance_archive").select("*").order("course_date", { ascending: false, nullsFirst: false });
    if (a.error) { if (isMissingTable(a.error)) miss.push("attendance_archive"); else toast.error("Archiv konnte nicht geladen werden"); setArchive([]); }
    else setArchive((a.data as ArchiveRow[]) ?? []);
    const i = await db.from("individual_attendance_lists").select("*");
    if (i.error) { if (isMissingTable(i.error)) miss.push("individual_attendance_lists"); setIndividual([]); }
    else setIndividual((i.data as IndividualList[]) ?? []);
    setMissing(miss);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const runBackfill = async () => {
    setBackfilling(true);
    setSummary(null);
    setProgress({ done: 0, total: 0 });
    try {
      const res = await backfillExpiredCourses((done, total) => setProgress({ done, total }));
      setSummary(res);
      const text = `${res.archiviert} archiviert, ${res.schonVorhanden} schon vorhanden, ${res.ohneTeilnehmer} ohne Teilnehmer`;
      if (res.fehler.length > 0) toast.error(`${text}, ${res.fehler.length} Fehler`);
      else toast.success(text);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Nachträgliches Archivieren fehlgeschlagen");
    } finally {
      setBackfilling(false);
      setProgress(null);
      await load();
    }
  };

  const entries = useMemo<Entry[]>(() => {
    const out: Entry[] = [];
    archive.forEach((r) => {
      (r.entries ?? []).forEach((e, idx) => out.push({
        key: `a-${r.id}-${idx}`, section: sectionOfPart(Number(r.part)), groupKey: `a-${r.id}`, groupTitle: `MGK Teil ${r.part}`, date: r.course_date, kind: `MGK Teil ${r.part}`, name: e.name || `${e.first_name} ${e.last_name}`.trim(),
        phone: e.phone, time: r.time, location: r.location, present: e.present, signature: e.signature,
        pdf: () => downloadPdf(buildArchivePdf(r), `Anwesenheit_MGK${r.part}_${(r.date_label || "").replace(/\./g, "-")}.pdf`),
      }));
    });
    individual.forEach((l) => {
      (l.parts ?? []).forEach((p, idx) => out.push({
        key: `i-${l.id}-${idx}`, section: "single", groupKey: `i-${l.id}`, groupTitle: `Einzelkurs · ${l.name || "ohne Namen"}`, date: p.date || null, kind: `Einzelkurs Teil ${idx + 1}`, name: l.name, phone: l.phone,
        time: p.time, location: p.location, present: p.present || !!p.signature, signature: p.signature,
        pdf: async () => {
          const sig = await fetchDefaultSignature().catch(() => null);
          downloadPdf(buildIndividualListPdf(l, sig), individualListFileName(l.name));
        },
      }));
    });
    return out;
  }, [archive, individual]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries
      .filter((e) => {
        if (q && !(e.name.toLowerCase().includes(q) || (e.phone ?? "").toLowerCase().includes(q) || toCh(e.date).includes(q))) return false;
        if (from && (!e.date || e.date < from)) return false;
        if (to && (!e.date || e.date > to)) return false;
        if (onlyPresent && !e.present) return false;
        return true;
      })
      .sort((x, y) => (y.date ?? "").localeCompare(x.date ?? "") || x.name.localeCompare(y.name));
  }, [entries, search, from, to, onlyPresent]);

  // Abschnitte: Teil 1 / 2 / 3 / Einzeln (Zähler nach Suche/Filter, ohne Abschnittsfilter)
  const [section, setSection] = useState<"all" | Section>("all");
  const sectionCounts = useMemo(() => {
    const c: Record<string, Set<string>> = { "1": new Set(), "2": new Set(), "3": new Set(), single: new Set() };
    filtered.forEach((e) => c[e.section].add(e.groupKey));
    return { all: new Set(filtered.map((e) => e.groupKey)).size, "1": c["1"].size, "2": c["2"].size, "3": c["3"].size, single: c.single.size };
  }, [filtered]);
  const shown = useMemo(() => (section === "all" ? filtered : filtered.filter((e) => e.section === section)), [filtered, section]);
  const presentCount = shown.filter((e) => e.present).length;

  // Nach Kurs gruppieren (ein Kurstag bzw. eine Einzelliste = eine Gruppe), Reihenfolge wie die sortierte Liste
  const groups = useMemo(() => {
    const map = new Map<string, { key: string; title: string; date: string | null; time: string; location: string; entries: Entry[] }>();
    shown.forEach((e) => {
      let g = map.get(e.groupKey);
      if (!g) { g = { key: e.groupKey, title: e.groupTitle, date: e.date, time: e.time, location: e.location, entries: [] }; map.set(e.groupKey, g); }
      g.entries.push(e);
    });
    return Array.from(map.values());
  }, [shown]);

  const [visible, setVisible] = useState(PAGE_SIZE);
  useEffect(() => { setVisible(PAGE_SIZE); }, [section, search, from, to, onlyPresent]);
  const [openKeys, setOpenKeys] = useState<Set<string>>(new Set());
  // Bei Suche/Filter alles aufgeklappt, sonst zugeklappt (kurze Übersicht pro Kurs)
  const filtersActive = !!(search.trim() || from || to || onlyPresent);
  const isOpen = (key: string) => filtersActive || openKeys.has(key);
  const toggle = (key: string) =>
    setOpenKeys((prev) => { const n = new Set(prev); if (n.has(key)) n.delete(key); else n.add(key); return n; });

  return (
    <Card>
      <CardContent className="p-0">
        <div className="flex flex-wrap items-end gap-3 p-3 border-b">
          <div className="grow min-w-[220px] max-w-sm">
            <Label>Schüler suchen</Label>
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, Telefon oder Datum (TT.MM.JJJJ)" />
          </div>
          <div><Label>Von</Label><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><Label>Bis</Label><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
          <label className="flex items-center gap-2 text-sm font-body pb-2">
            <input type="checkbox" checked={onlyPresent} onChange={(e) => setOnlyPresent(e.target.checked)} /> nur anwesend
          </label>
          <Button variant="outline" size="sm" onClick={load} disabled={loading} className="font-body mb-0.5">
            <RefreshCw className="w-4 h-4 mr-1" /> Aktualisieren
          </Button>
          <Button variant="outline" size="sm" onClick={runBackfill} disabled={backfilling || loading} className="font-body mb-0.5"
            title="Archiviert alle abgelaufenen Kurstermine, die noch nicht im Archiv sind. Vorhandene Einträge werden nicht überschrieben.">
            <Archive className="w-4 h-4 mr-1" />
            {backfilling ? `Archiviere… ${progress?.done ?? 0} / ${progress?.total ?? 0}` : "Abgelaufene Kurse archivieren"}
          </Button>
        </div>
        {summary && (
          <div className="px-4 py-2 text-xs font-body border-b">
            <p>
              Nachträglich archiviert: {summary.archiviert} · schon vorhanden: {summary.schonVorhanden} · ohne Teilnehmer: {summary.ohneTeilnehmer}
              {summary.ungueltigesDatum > 0 && ` · ungültiges Datum: ${summary.ungueltigesDatum}`} · Fehler: {summary.fehler.length}
            </p>
            {summary.fehler.length > 0 && (
              <ul className="list-disc pl-5 text-destructive">
                {summary.fehler.map((f, i) => <li key={i}>Teil {f.teil}, {f.datum}: {f.meldung}</li>)}
              </ul>
            )}
          </div>
        )}
        {missing.length > 0 && (
          <p className="p-4 text-sm text-destructive font-body">
            {missing.includes("attendance_archive") && MIGRATION_ARCHIVE_HINT}{" "}
            {missing.includes("individual_attendance_lists") && "Die Tabelle «individual_attendance_lists» fehlt noch (Migration 20261126120000)."}
          </p>
        )}
        <p className="px-4 py-2 text-xs text-muted-foreground font-body">
          {groups.length} Kurse · {shown.length} Einträge · {presentCount} anwesend · nach Kurs gruppiert, neueste zuerst. Gruppenlisten erscheinen hier, sobald du im Kurstermin
          «Abschliessen &amp; archivieren» klickst oder die Liste als PDF herunterlädst. Einzellisten erscheinen automatisch.
        </p>
        <div className="px-4 pb-2 flex flex-wrap gap-2">
          {SECTIONS.map((sct) => (
            <Button key={sct.value} size="sm" variant={section === sct.value ? "default" : "outline"} className="font-body h-8"
              onClick={() => setSection(sct.value)}>
              {sct.label} <span className="ml-1 opacity-70">({sectionCounts[sct.value]})</span>
            </Button>
          ))}
        </div>
        {!filtersActive && groups.length > 0 && (
          <div className="px-4 pb-2 flex gap-2">
            <Button variant="ghost" size="sm" className="font-body h-7 px-2" onClick={() => setOpenKeys(new Set(groups.map((g) => g.key)))}>Alle aufklappen</Button>
            <Button variant="ghost" size="sm" className="font-body h-7 px-2" onClick={() => setOpenKeys(new Set())}>Alle zuklappen</Button>
          </div>
        )}
        {loading ? <p className="p-6 text-muted-foreground text-center font-body">Laden...</p> : shown.length === 0 ? (
          <p className="p-6 text-muted-foreground text-center font-body">Keine Einträge gefunden.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Datum</TableHead>
                <TableHead>Kurs</TableHead>
                <TableHead>Schüler</TableHead>
                <TableHead>Zeit / Ort</TableHead>
                <TableHead>Anwesend</TableHead>
                <TableHead>Unterschrift</TableHead>
                <TableHead className="text-right">PDF</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.slice(0, visible).map((g) => {
                const open = isOpen(g.key);
                const present = g.entries.filter((e) => e.present).length;
                return [
                  <TableRow key={`h-${g.key}`} className="bg-section-alt hover:bg-section-alt cursor-pointer" onClick={() => toggle(g.key)}>
                    <TableCell colSpan={6} className="font-body">
                      <span className="inline-flex items-center gap-2">
                        {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        <span className="font-semibold">{toCh(g.date)}</span>
                        <span className="font-semibold">{g.title}</span>
                        <span className="text-muted-foreground text-xs">
                          {[g.time, g.location].filter(Boolean).join(" · ")} · {g.entries.length} {g.entries.length === 1 ? "Eintrag" : "Teilnehmer"} · {present} anwesend
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" title="Liste als PDF" onClick={(ev) => { ev.stopPropagation(); g.entries[0].pdf(); }}><FileDown className="w-4 h-4" /></Button>
                    </TableCell>
                  </TableRow>,
                  ...(open ? g.entries.map((e) => (
                    <TableRow key={e.key}>
                      <TableCell className="font-body whitespace-nowrap">{toCh(e.date)}</TableCell>
                      <TableCell className="font-body whitespace-nowrap">{e.kind}</TableCell>
                      <TableCell className="font-body font-medium">{e.name || "–"}</TableCell>
                      <TableCell className="font-body text-muted-foreground text-xs">{[e.time, e.location].filter(Boolean).join(" · ") || "–"}</TableCell>
                      <TableCell>{e.present ? <Check className="w-4 h-4 text-green-600" aria-label="anwesend" /> : <span className="text-muted-foreground">–</span>}</TableCell>
                      <TableCell>
                        {e.signature
                          ? <img src={e.signature} alt={`Unterschrift ${e.name}`} className="h-10 w-28 object-contain border border-border bg-white" />
                          : <span className="text-muted-foreground text-xs">keine</span>}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon" title="Liste als PDF" onClick={() => e.pdf()}><FileDown className="w-4 h-4" /></Button>
                      </TableCell>
                    </TableRow>
                  )) : []),
                ];
              })}
            </TableBody>
          </Table>
        )}
        {!loading && groups.length > visible && (
          <div className="p-3 text-center border-t">
            <Button variant="outline" size="sm" className="font-body" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
              Weitere {Math.min(PAGE_SIZE, groups.length - visible)} Kurse anzeigen ({groups.length - visible} übrig)
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default AdminAttendanceArchive;
