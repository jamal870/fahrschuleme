import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FileDown, PenLine, Check } from "lucide-react";
import { toast } from "sonner";
import SignaturePad from "./SignaturePad";
import { generateStudentAttendanceList, downloadPdf } from "@/lib/pdf-generator";
import { dayNameFromDateStr } from "@/lib/utils";

interface Props {
  open: boolean;
  onClose: () => void;
}

interface PartState {
  date: string; // JJJJ-MM-TT
  signature: string | null;
}

const emptyPart = (): PartState => ({ date: "", signature: null });
const today = () => new Date().toISOString().slice(0, 10);

const formatDate = (iso: string, withDay = true): string => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  const day = withDay ? dayNameFromDateStr(iso) : "";
  return `${day ? `${day}, ` : ""}${d}.${m}.${y}`;
};

/**
 * Einzel-Anwesenheitsliste: 1 Schüler, 3 Kursteile (M1–M3).
 * Eingetragen werden nur Name, Datum und das Datum der drei Kursteile.
 * Der Schüler unterschreibt je Kursteil (3 Unterschriften) auf dem Bildschirm
 * oder auf dem Ausdruck. Es wird nichts gespeichert.
 */
const StudentAttendanceDialog = ({ open, onClose }: Props) => {
  const [name, setName] = useState("");
  const [listDate, setListDate] = useState(today());
  const [parts, setParts] = useState<PartState[]>([emptyPart(), emptyPart(), emptyPart()]);
  const [signIdx, setSignIdx] = useState<number | null>(null);

  const setPart = (i: number, patch: Partial<PartState>) =>
    setParts((prev) => prev.map((p, k) => (k === i ? { ...p, ...patch } : p)));

  const reset = () => {
    setName(""); setListDate(today());
    setParts([emptyPart(), emptyPart(), emptyPart()]);
  };

  const download = () => {
    const doc = generateStudentAttendanceList(
      { name: name.trim(), date: formatDate(listDate, false) },
      parts.map((p, i) => ({ part: i + 1, date: formatDate(p.date), signature: p.signature }))
    );
    const nm = name.trim().replace(/[^\wäöüÄÖÜ-]+/g, "_") || "Schueler";
    downloadPdf(doc, `Anwesenheit_MGK_${nm}.pdf`);
    toast.success("PDF erstellt");
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading">Einzel-Anwesenheitsliste (1 Schüler, 3 Kursteile)</DialogTitle>
        </DialogHeader>

        <div className="grid sm:grid-cols-2 gap-3">
          <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Vorname Nachname" /></div>
          <div><Label>Datum</Label><Input type="date" value={listDate} onChange={(e) => setListDate(e.target.value)} /></div>
        </div>

        <div className="space-y-3 mt-2">
          {parts.map((p, i) => (
            <div key={i} className="border border-border p-3 space-y-2" style={{ borderRadius: "3px" }}>
              <div className="grid grid-cols-[auto_1fr] gap-3 items-end">
                <span className="font-heading font-bold text-sm pb-2">MGK Teil {i + 1}</span>
                <div><Label>Datum des Kurses</Label><Input type="date" value={p.date} onChange={(e) => setPart(i, { date: e.target.value })} /></div>
              </div>
              <div className="flex items-center gap-3">
                <Button type="button" variant="outline" size="sm" onClick={() => setSignIdx(i)} className="font-body">
                  <PenLine className="w-4 h-4 mr-1" /> {p.signature ? "Unterschrift ändern" : "Schüler unterschreibt"}
                </Button>
                {p.signature && (
                  <span className="flex items-center gap-2 text-xs text-muted-foreground font-body">
                    <Check className="w-4 h-4 text-green-600" /> unterschrieben
                    <img src={p.signature} alt="Unterschrift" className="h-8 border border-border bg-white" />
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>

        <p className="text-xs text-muted-foreground font-body">
          Ohne Bildschirm-Unterschrift bleibt das Feld leer und wird auf dem Ausdruck von Hand unterschrieben.
        </p>

        <div className="flex justify-between gap-2 mt-2">
          <Button type="button" variant="ghost" size="sm" onClick={reset} className="font-body">Zurücksetzen</Button>
          <Button type="button" onClick={download} className="font-body">
            <FileDown className="w-4 h-4 mr-1" /> PDF erstellen
          </Button>
        </div>

        <Dialog open={signIdx !== null} onOpenChange={(v) => !v && setSignIdx(null)}>
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle className="font-heading">
                Unterschrift – {name} · Teil {signIdx !== null ? signIdx + 1 : ""}
              </DialogTitle>
            </DialogHeader>
            {signIdx !== null && (
              <SignaturePad
                initial={parts[signIdx].signature}
                onSave={(data) => { setPart(signIdx, { signature: data }); setSignIdx(null); }}
                onCancel={() => setSignIdx(null)}
              />
            )}
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
};

export default StudentAttendanceDialog;
