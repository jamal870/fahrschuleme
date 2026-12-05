import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { toEmbedUrl } from "@/lib/presentation-embed";

const BUCKET = "presentations";
const sanitize = (name: string) => name.normalize("NFKD").replace(/[^\w.\-]+/g, "_").slice(-80);

export type EditablePresentation = {
  id: string;
  title: string;
  description: string | null;
  pptx_path: string | null;
  pdf_path: string | null;
  embed_url: string | null;
};

type Props = {
  item: EditablePresentation;
  onClose: () => void;
  onSaved: () => void;
};

/** Bestehenden Eintrag bearbeiten: Titel, Beschreibung, Google-Link, PDF und Quelldatei ersetzen. */
const PresentationEditDialog = ({ item, onClose, onSaved }: Props) => {
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description ?? "");
  const [embedUrl, setEmbedUrl] = useState(item.embed_url ?? "");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [srcFile, setSrcFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!title.trim()) return toast.error("Bitte einen Titel eingeben");
    const embed = embedUrl.trim() ? toEmbedUrl(embedUrl) : null;
    if (embedUrl.trim() && !embed) return toast.error("Google-Link nicht erkannt (Slides- oder Drive-Link einfügen)");
    setSaving(true);
    try {
      const folder = crypto.randomUUID();
      let pdf_path = item.pdf_path;
      let pptx_path = item.pptx_path;
      const toRemove: string[] = [];

      if (pdfFile) {
        const path = `${folder}/${sanitize(pdfFile.name)}`;
        const { error } = await supabase.storage.from(BUCKET).upload(path, pdfFile);
        if (error) throw error;
        if (item.pdf_path) toRemove.push(item.pdf_path);
        pdf_path = path;
      }
      if (srcFile) {
        const path = `${folder}/${sanitize(srcFile.name)}`;
        const { error } = await supabase.storage.from(BUCKET).upload(path, srcFile);
        if (error) throw error;
        if (item.pptx_path) toRemove.push(item.pptx_path);
        pptx_path = path;
      }

      const { error: upErr } = await supabase
        .from("presentations")
        .update({
          title: title.trim(),
          description: description.trim() || null,
          embed_url: embed,
          pdf_path,
          pptx_path,
        })
        .eq("id", item.id);
      if (upErr) throw upErr;

      // Alte Dateien erst nach erfolgreichem Speichern entfernen
      if (toRemove.length) await supabase.storage.from(BUCKET).remove(toRemove);

      toast.success("Gespeichert");
      onSaved();
      onClose();
    } catch (e) {
      toast.error("Speichern fehlgeschlagen: " + (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading">Präsentation bearbeiten</DialogTitle>
          <DialogDescription className="font-body">
            Titel, Beschreibung und Link ändern oder die PDF-Version ersetzen. Die Video-Zuordnung bleibt erhalten
            (bei geänderter Folienzahl unter «Videos» prüfen).
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="edit-title" className="font-body">Titel</Label>
            <Input id="edit-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-desc" className="font-body">Beschreibung (optional)</Label>
            <Textarea id="edit-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-embed" className="font-body">Google Slides / Drive Link</Label>
            <Input id="edit-embed" value={embedUrl} onChange={(e) => setEmbedUrl(e.target.value)} placeholder="https://docs.google.com/presentation/d/…" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-pdf" className="font-body">
              PDF-Version ersetzen {item.pdf_path ? "(aktuell: vorhanden)" : "(aktuell: keine)"}
            </Label>
            <Input id="edit-pdf" type="file" accept="application/pdf" onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-src" className="font-body">
              Quelldatei ersetzen (.pptx, .key, .zip) {item.pptx_path ? "(aktuell: vorhanden)" : "(aktuell: keine)"}
            </Label>
            <Input id="edit-src" type="file" accept=".pptx,.ppt,.key,.zip" onChange={(e) => setSrcFile(e.target.files?.[0] ?? null)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose} disabled={saving} className="font-body">Abbrechen</Button>
            <Button onClick={save} disabled={saving} className="font-body">{saving ? "Speichern…" : "Speichern"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PresentationEditDialog;
