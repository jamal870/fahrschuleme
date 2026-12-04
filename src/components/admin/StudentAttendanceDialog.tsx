import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FileDown, PenLine, Check, ChevronDown, Save } from "lucide-react";
import { toast } from "sonner";
import SignaturePad from "./SignaturePad";
import { downloadPdf } from "@/lib/pdf-generator";
import {
  buildIndividualListPdf, fetchDefaultSignature, individualListFileName, toCh, type IndividualList, type PartState,
} from "@/lib/individual-attendance";
import { dayNameFromDateStr } from "@/lib/utils";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Bestehende Liste bearbeiten (leer = neue Liste) */
  editing?: IndividualList | null;
  onSaved?: () => void;
}

const DEFAULT_LOCATION = "Güterstrasse 12, 5430 Wettingen";
const emptyPart = (): PartState => ({ date: "", time: "", location: DEFAULT_LOCATION, present: false, signature: null });

/**
 * Einzel-Anwesenheitsliste: 1 Schüler, 3 Kursteile (M1–M3).
 * Das PDF hat dieselben Felder wie die normale Teilnehmerliste (Kurs, Datum, Zeit,
 * Ort, Fahrlehrer, Anzahl, Filter; Spalten Name, Telefon, Geb., FA-Nr., Zahlart,
 * Status, Anw., Unterschrift; Unterschrift Fahrlehrer). Pflicht sind nur Name und
 * die Kursdaten. Gespeichert wird in der eigenen Tabelle individual_attendance_lists;
 * die normalen Teilnehmerlisten der Kurstermine werden weder ergänzt noch verändert.
 */
const StudentAttendanceDialog = ({ open, onClose, editing, onSaved }: Props) => {
  const [name, setName] = useState("");
  const [parts, setParts] = useState<PartState[]>([emptyPart(), emptyPart(), emptyPart()]);
  const [signIdx, setSignIdx] = useState<number | null>(null);
  const [showMore, setShowMore] = useState(false);
  // Weitere Angaben (optional, wie in der Teilnehmerliste)
  const [phone, setPhone] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [faNumber, setFaNumber] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [paid, setPaid] = useState(false);
  const [address, setAddress] = useState("");
  const [instructor, setInstructor] = useState("");
  const [instructorNumber, setInstructorNumber] = useState("");
  const [defaultSig, setDefaultSig] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    fetchDefaultSignature().then(setDefaultSig).catch(() => setDefaultSig(null));
    // Formular mit der bearbeiteten Liste füllen bzw. leeren
    const e = editing;
    setName(e?.name ?? ""); setAddress(e?.address ?? ""); setBirthDate(e?.birth_date ?? ""); setPhone(e?.phone ?? "");
    setFaNumber(e?.fa_number ?? ""); setPaymentMethod(e?.payment_method ?? ""); setPaid(e?.paid ?? false);
    setInstructor(e?.instructor ?? ""); setInstructorNumber(e?.instructor_number ?? "");
    setParts(
      [0, 1, 2].map((i) => ({ ...emptyPart(), ...(e?.parts?.[i] ?? {}) }))
    );
    setShowMore(!!(e && (e.phone || e.birth_date || e.fa_number || e.payment_method || e.paid || e.instructor)));
  }, [open, editing]);

  const setPart = (i: number, patch: Partial<PartState>) =>
    setParts((prev) => prev.map((p, k) => (k === i ? { ...p, ...patch } : p)));

  const reset = () => {
    setName(""); setPhone(""); setBirthDate(""); setFaNumber(""); setPaymentMethod(""); setPaid(false); setAddress("");
    setParts([emptyPart(), emptyPart(), emptyPart()]);
  };

  const current = () => ({
    name: name.trim(), address: address.trim(), birth_date: birthDate.trim(), phone: phone.trim(),
    fa_number: faNumber.trim(), payment_method: paymentMethod.trim(), paid,
    instructor: instructor.trim(), instructor_number: instructorNumber.trim(), parts,
  });

  const download = () => {
    const l = current();
    downloadPdf(buildIndividualListPdf(l, defaultSig), individualListFileName(l.name));
    toast.success("PDF erstellt");
  };

  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!name.trim()) { toast.error("Bitte einen Namen eintragen"); return; }
    setSaving(true);
    const l = current();
    const firstDate = l.parts.map((p) => p.date).filter(Boolean).sort()[0] ?? null;
    const row = { ...l, first_date: firstDate, updated_at: new Date().toISOString() };
    // Tabelle ist nicht in den generierten Typen -> bewusst untypisiert
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const table = (supabase as any).from("individual_attendance_lists");
    const { error } = editing ? await table.update(row).eq("id", editing.id) : await table.insert(row);
    setSaving(false);
    if (error) {
      toast.error(error.code === "42P01" || /does not exist|schema cache/i.test(error.message ?? "")
        ? "Tabelle fehlt noch: bitte die SQL-Migration ausführen (siehe Hinweis im Tab «Einzellisten»)."
        : "Speichern fehlgeschlagen");
      return;
    }
    toast.success("Einzelliste gespeichert");
    onSaved?.();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading">Einzel-Anwesenheitsliste (1 Schüler, 3 Kursteile)</DialogTitle>
        </DialogHeader>

        <div className="grid sm:grid-cols-2 gap-3">
          <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Vorname Nachname" /></div>
          <div><Label>Adresse des Schülers</Label><Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Strasse Nr., PLZ Ort" /></div>
        </div>

        <div className="space-y-3 mt-2">
          {parts.map((p, i) => (
            <div key={i} className="border border-border p-3 space-y-2" style={{ borderRadius: "3px" }}>
              <span className="font-heading font-bold text-sm">MGK Teil {i + 1}</span>
              <div className="grid sm:grid-cols-3 gap-3">
                <div><Label>Datum des Kurses</Label><Input type="date" value={p.date} onChange={(e) => setPart(i, { date: e.target.value })} /></div>
                <div><Label>Uhrzeit</Label><Input value={p.time} onChange={(e) => setPart(i, { time: e.target.value })} placeholder="11:00–15:00" /></div>
                <div><Label>Adresse des Kurses</Label><Input value={p.location} onChange={(e) => setPart(i, { location: e.target.value })} /></div>
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <Button type="button" variant="outline" size="sm" onClick={() => setSignIdx(i)} className="font-body">
                  <PenLine className="w-4 h-4 mr-1" /> {p.signature ? "Unterschrift ändern" : "Schüler unterschreibt"}
                </Button>
                <label className="flex items-center gap-2 text-sm font-body">
                  <Checkbox checked={p.present} onCheckedChange={(v) => setPart(i, { present: v === true })} /> anwesend
                </label>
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

        <button type="button" onClick={() => setShowMore((v) => !v)} className="flex items-center gap-1 text-sm font-body text-primary">
          <ChevronDown className={`w-4 h-4 transition-transform ${showMore ? "rotate-180" : ""}`} /> Weitere Angaben (optional)
        </button>
        {showMore && (
          <div className="grid sm:grid-cols-2 gap-3">
            <div><Label>Telefon</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
            <div><Label>Geburtsdatum</Label><Input value={birthDate} onChange={(e) => setBirthDate(e.target.value)} placeholder="TT.MM.JJJJ" /></div>
            <div><Label>FA-Nr.</Label><Input value={faNumber} onChange={(e) => setFaNumber(e.target.value)} /></div>
            <div>
              <Label>Zahlart</Label>
              <Select value={paymentMethod || "none"} onValueChange={(v) => setPaymentMethod(v === "none" ? "" : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">–</SelectItem>
                  <SelectItem value="Bar">Bar</SelectItem>
                  <SelectItem value="TWINT">TWINT</SelectItem>
                  <SelectItem value="Karte">Karte</SelectItem>
                  <SelectItem value="Überweisung">Überweisung</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm font-body">
                <Checkbox checked={paid} onCheckedChange={(v) => setPaid(v === true)} /> Bezahlt
              </label>
            </div>
            <div><Label>Fahrlehrer</Label><Input value={instructor} onChange={(e) => setInstructor(e.target.value)} /></div>
            <div><Label>Fahrlehrer-Nr.</Label><Input value={instructorNumber} onChange={(e) => setInstructorNumber(e.target.value)} /></div>
          </div>
        )}

        <p className="text-xs text-muted-foreground font-body">
          Ohne Bildschirm-Unterschrift bleibt das Feld leer und wird auf dem Ausdruck von Hand unterschrieben.
        </p>

        <div className="flex justify-between gap-2 mt-2">
          <Button type="button" variant="ghost" size="sm" onClick={reset} className="font-body">Zurücksetzen</Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={download} className="font-body">
              <FileDown className="w-4 h-4 mr-1" /> PDF erstellen
            </Button>
            <Button type="button" onClick={save} disabled={saving} className="font-body">
              <Save className="w-4 h-4 mr-1" /> {editing ? "Änderungen speichern" : "Speichern"}
            </Button>
          </div>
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
