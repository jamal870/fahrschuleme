import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FileDown, Pencil, Trash2, Plus } from "lucide-react";
import { toast } from "sonner";
import { downloadPdf } from "@/lib/pdf-generator";
import StudentAttendanceDialog from "./StudentAttendanceDialog";
import { buildIndividualListPdf, fetchDefaultSignature, individualListFileName, type IndividualList } from "@/lib/individual-attendance";

const toCh = (iso?: string | null) => {
  const m = (iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : "–";
};

const MIGRATION_HINT =
  "Die Tabelle «individual_attendance_lists» fehlt noch. Bitte die Datei supabase/migrations/20261126120000_individual_attendance_lists.sql im SQL-Editor der Datenbank ausführen.";

/**
 * Gespeicherte Einzel-Anwesenheitslisten (1 Schüler, 3 Kursteile), nach Kursdatum sortiert.
 * Getrennt von den Gruppenlisten der Kurstermine.
 */
const IndividualListsPanel = ({ refreshKey, onNew }: { refreshKey: number; onNew: () => void }) => {
  const [rows, setRows] = useState<IndividualList[]>([]);
  const [loading, setLoading] = useState(true);
  const [missingTable, setMissingTable] = useState(false);
  const [editing, setEditing] = useState<IndividualList | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    // Tabelle ist nicht in den generierten Typen -> bewusst untypisiert
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from("individual_attendance_lists")
      .select("*")
      .order("first_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false });
    if (error) {
      setMissingTable(error.code === "42P01" || /does not exist|schema cache/i.test(error.message ?? ""));
      if (!(error.code === "42P01")) toast.error("Einzellisten konnten nicht geladen werden");
      setRows([]);
    } else {
      setMissingTable(false);
      setRows((data as IndividualList[]) ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load, refreshKey]);

  const pdf = async (l: IndividualList) => {
    const sig = await fetchDefaultSignature().catch(() => null);
    downloadPdf(buildIndividualListPdf(l, sig), individualListFileName(l.name));
  };

  const remove = async (l: IndividualList) => {
    if (!window.confirm(`Einzelliste von «${l.name || "ohne Namen"}» wirklich löschen?`)) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any).from("individual_attendance_lists").delete().eq("id", l.id);
    if (error) toast.error("Löschen fehlgeschlagen");
    else { toast.success("Gelöscht"); load(); }
  };

  return (
    <Card>
      <CardContent className="p-0">
        <div className="flex items-center justify-between gap-2 p-3 border-b">
          <p className="text-sm text-muted-foreground font-body">
            Einzelkurse (Schüler ohne Gruppe), nach Kursdatum sortiert. Getrennt von den Teilnehmerlisten der Kurstermine.
          </p>
          <Button size="sm" onClick={onNew} className="font-body shrink-0"><Plus className="w-4 h-4 mr-1" /> Neue Einzelliste</Button>
        </div>
        {missingTable && <p className="p-4 text-sm text-destructive font-body">{MIGRATION_HINT}</p>}
        {loading ? <p className="p-6 text-muted-foreground text-center font-body">Laden...</p> : rows.length === 0 && !missingTable ? (
          <p className="p-6 text-muted-foreground text-center font-body">Noch keine Einzellisten gespeichert.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Kursdaten</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Adresse</TableHead>
                <TableHead>Unterschriften</TableHead>
                <TableHead className="text-right">Aktionen</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="font-body whitespace-nowrap">
                    {(l.parts ?? []).map((p, i) => <div key={i}>T{i + 1}: {toCh(p.date)}</div>)}
                  </TableCell>
                  <TableCell className="font-body font-medium">{l.name || "–"}</TableCell>
                  <TableCell className="font-body text-muted-foreground">{l.address || "–"}</TableCell>
                  <TableCell className="font-body">{(l.parts ?? []).filter((p) => p.signature).length} / 3</TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <Button variant="ghost" size="icon" title="PDF" onClick={() => pdf(l)}><FileDown className="w-4 h-4" /></Button>
                    <Button variant="ghost" size="icon" title="Bearbeiten" onClick={() => setEditing(l)}><Pencil className="w-4 h-4" /></Button>
                    <Button variant="ghost" size="icon" title="Löschen" onClick={() => remove(l)}><Trash2 className="w-4 h-4 text-destructive" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
      <StudentAttendanceDialog open={!!editing} editing={editing} onClose={() => setEditing(null)} onSaved={load} />
    </Card>
  );
};

export default IndividualListsPanel;
