import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import Seo, { BUSINESS_ID } from "@/components/Seo";
import { tenantConfig } from "@/config/tenant";
import { dedupeCourses } from "@/lib/course-dedupe";
import { usePrerenderData } from "@/lib/prerender-data";
import { zurichDateTime } from "@/lib/zurich-time";

interface CourseRow {
  id: string;
  part: number;
  day: string;
  date: string;       // "dd.mm.yyyy"
  time: string;       // "HH:MM – HH:MM"
  location: string;
  instructor: string | null;
  spots_available: number;
  price: number;
}

const SITE_URL = "https://www.fahrschule-me.ch";

const toIsoDate = (d: string) => {
  const [dd, mm, yyyy] = d.split(".");
  return `${yyyy}-${mm}-${dd}`;
};

const splitTime = (t: string) => {
  const m = t.match(/(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})/);
  return m ? [m[1], m[2]] : ["08:00", "12:00"];
};

const buildEventJsonLd = (rows: CourseRow[]) =>
  rows.map((r) => {
    const iso = toIsoDate(r.date);
    const [start, end] = splitTime(r.time);
    return {
      "@context": "https://schema.org",
      "@type": "Event",
      name: `Motorrad-Grundkurs Teil ${r.part} – ${tenantConfig.brand.name}`,
      startDate: zurichDateTime(iso, start),
      endDate: zurichDateTime(iso, end),
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      location: {
        "@type": "Place",
        name: `${r.location} – ${tenantConfig.brand.name}`,
        address: {
          "@type": "PostalAddress",
          streetAddress: tenantConfig.contact.address.street,
          addressLocality: tenantConfig.location.city,
          postalCode: "5430",
          addressCountry: "CH",
        },
      },
      organizer: { "@id": BUSINESS_ID },
      offers: {
        "@type": "Offer",
        price: r.price,
        priceCurrency: "CHF",
        availability:
          r.spots_available > 0
            ? "https://schema.org/InStock"
            : "https://schema.org/SoldOut",
        url: `${SITE_URL}/grundkurs/`,
        validFrom: new Date().toISOString(),
      },
      description: `Motorrad-Grundkurs Teil ${r.part} (4h) in ${r.location}. Kategorien A1, A2, A.`,
    };
  });

const Kurstermine = () => {
  // Beim Build vorgeladene Termine (nur zukünftige), damit das statische HTML Inhalt hat;
  // im Browser werden sie sofort neu geladen.
  const prerendered = usePrerenderData()?.courseDates as CourseRow[] | undefined;
  const [rows, setRows] = useState<CourseRow[]>(() =>
    prerendered ? dedupeCourses(prerendered.filter((r) => new Date(toIsoDate(r.date)) >= new Date(new Date().setHours(0, 0, 0, 0)))) : [],
  );
  const [loading, setLoading] = useState(!prerendered);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase
        .from("course_dates")
        .select("id, part, day, date, time, location, instructor, spots_available, price")
        .order("date");
      if (!error && data) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const future = (data as CourseRow[]).filter((r) => {
          const iso = toIsoDate(r.date);
          return new Date(iso) >= today;
        });
        setRows(dedupeCourses(future));
      }
      setLoading(false);
    })();
  }, []);

  const byPart = (p: number) => rows.filter((r) => r.part === p);

  const renderPart = (p: number) => {
    const items = byPart(p);
    return (
      <div key={p} className="mb-10">
        <h2 className="font-heading text-2xl md:text-3xl font-bold mb-4">
          Teil {p}
        </h2>
        {items.length === 0 ? (
          <p className="text-muted-foreground font-body">Aktuell keine Termine.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {items.map((r) => (
              <div
                key={r.id}
                className="border border-border bg-card p-4 flex items-center justify-between"
                style={{ borderRadius: "3px" }}
              >
                <div>
                  <div className="font-heading font-bold text-lg">
                    {r.day}, {r.date}
                  </div>
                  <div className="text-sm text-muted-foreground font-body">
                    {r.time} · {r.location}
                  </div>
                  <div className="text-sm font-body mt-1">
                    CHF {r.price}.–{" "}
                    <span
                      className={
                        r.spots_available > 0 ? "text-primary" : "text-destructive"
                      }
                    >
                      · {r.spots_available > 0 ? `${r.spots_available} Plätze frei` : "Ausgebucht"}
                    </span>
                  </div>
                </div>
                <Link
                  to="/grundkurs/"
                  className="inline-flex items-center px-3 py-2 bg-primary text-primary-foreground font-heading font-bold text-xs uppercase tracking-wide hover:opacity-90"
                  style={{ borderRadius: "3px" }}
                >
                  Buchen
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-background">
      <Seo
        title="Motorrad-Grundkurs in Wettingen: Termine & Buchung | Fahrschule me"
        description="Alle aktuellen MGK-Termine in Wettingen: Teil 1, 2 und 3 mit freien Plätzen, Preisen und direkter Online-Buchung bei Fahrschule me."
        path="/kurstermine"
        jsonLd={rows.length ? buildEventJsonLd(rows) : undefined}
      />
      <SiteHeader />
      <main className="max-w-5xl mx-auto px-6 py-10">
        <h1 className="font-heading text-3xl md:text-4xl font-bold mb-2">
          Motorrad-Grundkurs Termine in Wettingen
        </h1>
        <p className="text-muted-foreground font-body mb-8">
          Alle freien Termine für den Motorrad-Grundkurs bei {tenantConfig.brand.name}. Der Kurs besteht aus 3 Teilen
          (je 4h) und ist für die Kategorien A1, A2 und A gesetzlich vorgeschrieben.
        </p>
        <p className="text-muted-foreground font-body mb-8">
          So buchst du: Klicke bei einem Termin auf «Buchen». Auf der Buchungsseite wählst du die Termine der drei
          Kursteile in der richtigen Reihenfolge, gibst deine Angaben ein und schliesst die Buchung ab. Die
          Bestätigung erhältst du per E-Mail.
        </p>
        <section className="font-body text-muted-foreground space-y-4 my-8">
          <h2 className="text-xl font-heading font-bold text-foreground">Motorrad-Grundkurs Termine sinnvoll planen</h2>
          <p>Die Motorrad-Grundkurs Termine sind nach Kursteilen gegliedert. Vergleiche die angebotenen Tage und Uhrzeiten mit deinem Kalender und prüfe, welche Teile du für deine Ausbildung benötigst. Bei mehreren Kursteilen ist die richtige Reihenfolge wichtig. Plane auch die Anfahrt ein und kontrolliere den angegebenen Kursort.</p>
          <p>Die Terminübersicht hilft dir bei der Planung deiner Kursteile. Vergleiche die Termine und berücksichtige dabei auch mögliche Überschneidungen mit Arbeit, Schule oder Ferien. Ob ein Termin für deine Buchung verfügbar ist, prüfst du bei der Anmeldung. Wenn du keinen passenden Termin findest oder Fragen zu deiner Kategorie hast, wende dich an die Fahrschule, bevor du einen Kursteil auswählst.</p>
        </section>

        {loading ? (
          <p className="font-body">Termine werden geladen…</p>
        ) : rows.length === 0 ? (
          <section
            className="border border-border bg-card p-6 font-body space-y-4"
            style={{ borderRadius: "3px" }}
          >
            <h2 className="font-heading text-2xl font-bold text-foreground">
              Aktuell sind keine Kurstage ausgeschrieben
            </h2>
            <p className="text-muted-foreground">
              Neue Termine für Teil 1, 2 und 3 des Motorrad-Grundkurses geben wir hier bekannt,
              sobald sie feststehen. Wenn du schon jetzt einen Platz möchtest, melde dich bei uns:
              Wir informieren dich, sobald ein passender Kurs geplant ist.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/kontakt/"
                className="inline-flex items-center px-4 py-3 bg-primary text-primary-foreground font-heading font-bold text-xs uppercase tracking-wide hover:opacity-90"
                style={{ borderRadius: "3px" }}
              >
                Termin anfragen
              </Link>
              <Link
                to="/motorrad-grundkurs-wettingen/"
                className="inline-flex items-center px-4 py-3 border border-border font-heading font-bold text-xs uppercase tracking-wide hover:bg-muted"
                style={{ borderRadius: "3px" }}
              >
                Infos zum Motorrad-Grundkurs
              </Link>
              <Link
                to="/grundkurs/"
                className="inline-flex items-center px-4 py-3 border border-border font-heading font-bold text-xs uppercase tracking-wide hover:bg-muted"
                style={{ borderRadius: "3px" }}
              >
                Grundkurs buchen
              </Link>
            </div>
          </section>
        ) : (
          <>
            {renderPart(1)}
            {renderPart(2)}
            {renderPart(3)}
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
};

export default Kurstermine;
