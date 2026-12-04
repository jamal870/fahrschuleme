import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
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
  time: string;
  location: string;
  present: boolean;
  signature: string | null;
}

const DEFAULT_LOCATION = "Güterstrasse 12, 5430 Wettingen";

const emptyPart = (): PartState => ({ date: "", time: "", location: DEFAULT_LOCATION, present: false, signature: null });

const formatDate = (iso: string): string => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  const day = dayNameFromDateStr(iso);
  return `${day ? `${day}, ` : ""}${d}.${m}.${y}`;
};

/**
 * Einzel-Anwesenheitsliste: 1 Schüler, 3 Kursteile (M1–M3).
 * Alles wird von Hand eingetragen, nichts wird gespeichert. Der Schüler kann
 * je Kursteil direkt auf dem Bildschirm unterschreiben (3 Unterschriften) oder
 * die ausgedruckte Liste von Hand unterschreiben.
 */
const StudentAttendanceDialog = ({ open, onClose }: Props) => {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [phone, setPhone] = useState("");
  const [faNumber, setFaNumber] = useState("");
  const [category, setCategory] = useState("");
  const [instructor, setInstructor] = useState("");
  const [instructorNumber, setInstructorNumber] = useState("");
  const [parts, setParts] = useState<PartState[]>([emptyPart(), emptyPart(), emptyPart()]);
  const [signIdx, setSignIdx] = useState<number | null>(null);

  const setPart = (i: number, patch: Partial<PartState>) =>
    setParts((prev) => prev.map((p, k) => (k === i ? { ...p, ...patch } : p)));

  const reset = () => {
    setFirstName(""); setLastName(""); setBirthDate(""); setPhone(""); setFaNumber(""); setCategory("");
    setParts([emptyPart(), emptyPart(), emptyPart()]);
  };

  const download = () => {
    const doc = generateStudentAttendanceList(
      {
        first_name: firstName.trim(), last_name: lastName.trim(),
        birth_date: birthDate.trim(), phone: phone.trim(), fa_number: faNumber.trim(),
        category: category.trim(), instructor: instructor.trim(), instructor_number: instructorNumber.trim(),
      },
      parts.map((p, i) => ({
        part: i + 1,
        date: formatDate(p.date),
        time: p.time.trim(),
        location: p.location.trim(),
        present: p.present,
        signature: p.signature,
      }))
    );
    const nm = `${lastName}_${firstName}`.trim().replace(/[^\wäöüÄÖÜ-]+/g, "_") || "Schueler";
    downloadPdf(doc, `Anwesenheit_MGK_${nm}.pdf`);
    toast.success("PDF erstellt");
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading">Einzel-Anwesenheitsliste (1 Schüler, 3 Kursteile)</DialogTitle>
        </DialogHeader>

        <div className="grid sm:grid-cols-3 gap-3">
          <div><Label>Vorname</Label><Input value={firstName} onChange={(e) => setFirstName(e.target.value)} /></div>
          <div><Label>Nachname</Label><Input value={lastName} onChange={(e) => setLastName(e.target.value)} /></div>
          <div><Label>Geburtsdatum</Label><Input value={birthDate} onChange={(e) => setBirthDate(e.target.value)} placeholder="TT.MM.JJJJ" /></div>
          <div><Label>Telefon</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
          <div><Label>FA-Nr. (Lernfahrausweis)</Label><Input value={faNumber} onChange={(e) => setFaNumber(e.target.value)} /></div>
          <div><Label>Kategorie</Label><Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="A1 / A2 / A" /></div>
          <div><Label>Fahrlehrer</Label><Input value={instructor} onChange={(e) => setInstructor(e.target.value)} /></div>
          <div><Label>Fahrlehrer-Nr.</Label><Input value={instructorNumber} onChange={(e) => setInstructorNumber(e.target.value)} /></div>
        </div>

        <div className="space-y-3 mt-2">
          {parts.map((p, i) => (
            <div key={i} className="border border-border p-3 space-y-2" style={{ borderRadius: "3px" }}>
              <div className="flex items-center justify-between">
                <span className="font-heading font-bold text-sm">MGK Teil {i + 1}</span>
                <label className="flex items-center gap-2 text-sm font-body">
                  <Checkbox checked={p.present} onCheckedChange={(v) => setPart(i, { present: v === true })} />
                  anwesend
                </label>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <div><Label>Datum</Label><Input type="date" value={p.date} onChange={(e) => setPart(i, { date: e.target.value })} /></div>
                <div><Label>Zeit</Label><Input value={p.time} onChange={(e) => setPart(i, { time: e.target.value })} placeholder="08:00–12:00" /></div>
                <div><Label>Ort</Label><Input value={p.location} onChange={(e) => setPart(i, { location: e.target.value })} /></div>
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
                Unterschrift – {firstName} {lastName} · Teil {signIdx !== null ? signIdx + 1 : ""}
              </DialogTitle>
            </DialogHeader>
            {signIdx !== null && (
              <SignaturePad
                initial={parts[signIdx].signature}
                onSave={(data) => { setPart(signIdx, { signature: data, present: true }); setSignIdx(null); }}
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
