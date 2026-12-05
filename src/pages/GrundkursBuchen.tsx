import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Bike, Check, MapPin, Clock, User, AlertCircle, CreditCard, Loader2, Sparkles, Tag, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CourseDate } from "@/data/courses";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import PromoPrice from "@/components/PromoPrice";
import { dedupeCourses } from "@/lib/course-dedupe";

import BrandLogo from "@/components/BrandLogo";
import SiteHeader from "@/components/SiteHeader";
import Seo from "@/components/Seo";
const LFA_MUSTER_URL = "/images/lernfahrausweis-muster.jpeg";

interface Promotion {
  id: string;
  title: string;
  description: string | null;
  price: string | null;
  badge: string | null;
  original_price: number | null;
  discount_price: number | null;
  category: string | null;
  starts_at: string | null;
  ends_at: string | null;
}

const isPromotionActive = (p: Promotion | null): boolean => {
  if (!p) return false;
  const now = new Date();
  if (p.starts_at && new Date(p.starts_at) > now) return false;
  if (p.ends_at && new Date(p.ends_at) < now) return false;
  return true;
};

// Parse "DD.MM.YYYY" to a comparable Date
function parseCourseDate(dateStr: string): Date {
  const [day, month, year] = dateStr.split('.');
  return new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
}

// Compute German weekday from "DD.MM.YYYY" (source of truth = the date itself)
const WEEKDAYS_DE = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
function weekdayFromDate(dateStr: string): string {
  const d = parseCourseDate(dateStr);
  return WEEKDAYS_DE[d.getDay()] ?? "";
}


const bookingSchema = z.object({
  firstName: z.string().trim().min(1, "Vorname ist ein Pflichtfeld"),
  lastName: z.string().trim().min(1, "Nachname ist ein Pflichtfeld"),
  email: z.string().trim().email("Ungültige E-Mail-Adresse"),
  phone: z.string().trim().min(1, "Telefonnummer ist ein Pflichtfeld"),
  address: z.string().trim().min(1, "Adresse ist ein Pflichtfeld"),
  postalCode: z.string().trim().min(4, "PLZ ist ein Pflichtfeld").max(10),
  city: z.string().trim().min(1, "Stadt ist ein Pflichtfeld"),
  faNumber: z.string().trim().min(1, "FA-Nummer ist ein Pflichtfeld").max(30, "FA-Nummer darf maximal 30 Zeichen haben"),
  birthDate: z.string().trim().min(1, "Geburtsdatum ist ein Pflichtfeld"),
  category: z.string().min(1, "Kategorie ist ein Pflichtfeld"),
});

const A1_TEIL3_PRICE = 250;

export default function GrundkursBuchen() {
  const [searchParams] = useSearchParams();
  const a1Only = searchParams.get("a1") === "1";

  const [selections, setSelections] = useState<Record<number, CourseDate | null>>({ 1: null, 2: null, 3: null });
  const [coursesData, setCoursesData] = useState<Record<number, CourseDate[]>>({});
  const [loadingPart, setLoadingPart] = useState<number | null>(null);
  const [promotion, setPromotion] = useState<Promotion | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [city, setCity] = useState("");
  const [faNumber, setFaNumber] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [category, setCategory] = useState("A1 bis 125ccm");
  const [paymentMethod, setPaymentMethod] = useState<"stripe" | "barzahlung" | "ueberweisung">("barzahlung");
  const [a1Confirmed, setA1Confirmed] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  // Im statischen HTML (Prerender, Suchmaschinen ohne JS) sind die Termine noch nicht geladen:
  // dort "werden geladen" zeigen statt fälschlich "Keine verfügbaren Termine".
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [termsAccepted, setTermsAccepted] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const part2Ref = useRef<HTMLDivElement>(null);
  const part3Ref = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLDivElement>(null);

  // Load all 3 parts upfront so customers can browse M2/M3 before selecting M1.
  // In A1-only mode load only Teil 3.
  useEffect(() => {
    if (a1Only) {
      loadCourseDates(3);
    } else {
      loadCourseDates(1);
      loadCourseDates(2);
      loadCourseDates(3);
    }

    // Aktive MGK-Aktion laden
    (async () => {
      const { data } = await supabase
        .from("promotions")
        .select("id,title,description,price,badge,original_price,discount_price,category,starts_at,ends_at")
        .eq("active", true)
        .in("category", ["mgk", "grundkurs"])
        .order("sort_order", { ascending: true })
        .limit(1);
      const first = (data || [])[0] as Promotion | undefined;
      if (first && isPromotionActive(first)) setPromotion(first);
    })();
  }, [a1Only]);

  const loadCourseDates = async (part: number) => {
    setLoadingPart(part);
    const { data, error } = await supabase
      .from('course_dates')
      .select('*')
      .eq('part', part)
      .order('date');
    if (!error && data) {
      setCoursesData(prev => ({
        ...prev,
        [part]: dedupeCourses(
          data.map((d: any) => ({
            id: d.id, day: d.day, date: d.date, time: d.time, location: d.location,
            instructor: d.instructor || undefined, price: Number(d.price), spotsAvailable: d.spots_available,
          })),
          part,
        ),
      }));
    }
    setLoadingPart(null);
  };

  const selectCourse = async (part: number, course: CourseDate) => {
    // Clear subsequent selections when changing a previous part
    const updated: Record<number, CourseDate | null> = { ...selections, [part]: course };
    for (let p = part + 1; p <= 3; p++) {
      updated[p] = null;
    }
    setSelections(updated);

    // In A1-only mode: jump straight to form after Teil 3 selection
    if (a1Only) {
      setTimeout(() => {
        formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 200);
      return;
    }

    // Auto-load and scroll to next part
    const nextPart = part + 1;
    if (nextPart <= 3) {
      await loadCourseDates(nextPart);
      setTimeout(() => {
        const ref = nextPart === 2 ? part2Ref : part3Ref;
        ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 200);
    } else {
      // All parts selected, scroll to form
      setTimeout(() => {
        formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 200);
    }
  };

  const handleSubmit = async () => {
    const result = bookingSchema.safeParse({ firstName, lastName, email, phone, address, postalCode, city, faNumber, birthDate, category });
    if (!result.success) {
      const fieldErrors: Record<string, string> = {};
      result.error.errors.forEach((e) => { fieldErrors[e.path[0] as string] = e.message; });
      setErrors(fieldErrors);
      return;
    }
    if (a1Only && !a1Confirmed) {
      toast.error("Bitte bestätige, dass du bereits im Besitz von A1 bist.");
      return;
    }
    if (!termsAccepted) {
      toast.error("Bitte akzeptiere die AGB und die Datenschutzerklärung.");
      return;
    }

    setErrors({});
    setIsSubmitting(true);

      const selectedCoursesWithParts = Object.entries(selections)
        .filter(([, v]) => v !== null)
        .map(([part, course]) => ({ part: parseInt(part), course: course! }));
      const selectedCourses = selectedCoursesWithParts.map(({ course }) => course);
      const total = a1Only
        ? A1_TEIL3_PRICE
        : selectedCoursesWithParts.reduce((sum, { part, course }) => sum + getCoursePrice(course, part), 0);
    const isOnline = paymentMethod === "stripe";
    const checkoutWindow = isOnline ? window.open("", "_blank") : null;

    if (isOnline && !checkoutWindow) {
      toast.error("Popup blockiert – bitte Popups erlauben und erneut versuchen.");
      setIsSubmitting(false);
      return;
    }

    let pendingBookingId: string | null = null;
    let paymentStartFailed = false;
    try {
      // Create booking via server-side edge function
      const { data: bookingResult, error: bookingError } = await supabase.functions.invoke('create-booking', {
        body: {
          bookingType: 'grundkurs',
          firstName, lastName, email, phone, address, postalCode, city,
          faNumber, birthDate,
          paymentMethod,
          totalPrice: total,
          courseDateIds: selectedCourses.map(c => c.id),
        },
      });

      if (bookingError || !bookingResult?.bookingId) {
        // Fachliche Fehlermeldung des Servers (z. B. Doppelbuchung, ausgebucht) anzeigen
        let serverMsg: string | undefined = bookingResult?.error;
        try {
          const body = await (bookingError as { context?: Response } | null)?.context?.json();
          if (body?.error) serverMsg = body.error;
        } catch { /* keine JSON-Antwort */ }
        const err = new Error(serverMsg || bookingError?.message || "Buchung fehlgeschlagen");
        (err as Error & { userMessage?: string }).userMessage = serverMsg;
        throw err;
      }

      pendingBookingId = bookingResult.bookingId;

      if (!isOnline) {
        toast.success("Buchung erfolgreich! Du erhältst die Bestätigung per E-Mail mit Zahlungsinformationen.");
        // Redirect to success page
        window.location.assign(`/buchung-erfolgreich?booking_id=${bookingResult.bookingId}`);
        return;
      }

      // Create Stripe checkout session
      const { data: stripeData, error: stripeError } = await supabase.functions.invoke('create-course-payment', {
        body: {
          bookingId: bookingResult.bookingId,
          email: email.trim().toLowerCase(),
          customerName: `${firstName} ${lastName}`,
        },
      });

      if (stripeError || !stripeData?.url) {
        paymentStartFailed = true;
        try {
          // Grund aus der Antwort der Funktion für die Fehlersuche in der Konsole ausgeben
          const body = await (stripeError as { context?: Response } | null)?.context?.json();
          console.error("[create-course-payment]", body?.detail ?? body ?? stripeError);
        } catch {
          console.error("[create-course-payment]", stripeError);
        }
        throw new Error(stripeError?.message || "Stripe-Zahlung konnte nicht gestartet werden.");
      }

      try {
        checkoutWindow!.location.replace(stripeData.url);
      } catch {
        checkoutWindow!.location.href = stripeData.url;
      }
      toast.success("Zahlungsseite geöffnet – bitte im neuen Tab bezahlen. Nach erfolgreicher Zahlung erhältst du die Bestätigung per E-Mail.");
    } catch (err) {
      try {
        checkoutWindow?.close();
      } catch {
        // no-op
      }
      console.error('Booking error:', err);
      if (paymentStartFailed && pendingBookingId) {
        // Reservierte Plätze sofort freigeben, damit ein erneuter Versuch nicht
        // zusätzliche "Zahlung offen"-Buchungen erzeugt.
        supabase.functions
          .invoke("cancel-course-payment", { body: { bookingId: pendingBookingId } })
          .catch((e) => console.warn("[release pending booking]", e));
        toast.error("Die Online-Zahlung konnte nicht gestartet werden. Es wurde nichts gebucht. Bitte wähle Barzahlung/Überweisung oder melde dich telefonisch bei uns.");
      } else {
        const userMessage = (err as Error & { userMessage?: string })?.userMessage;
        toast.error(userMessage || "Buchung fehlgeschlagen. Bitte versuche es erneut.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedCourses = Object.entries(selections)
    .filter(([, v]) => v !== null)
    .map(([part, course]) => ({ part: parseInt(part), course: course! }));

  const getCoursePrice = (course: CourseDate, part: number) => {
    if (a1Only && part === 3) return A1_TEIL3_PRICE;
    if (isPromotionActive(promotion) && promotion?.discount_price != null) return promotion.discount_price;
    return course.price;
  };

  const originalBasePrice = a1Only
    ? A1_TEIL3_PRICE
    : selectedCourses.reduce((sum, { course }) => sum + course.price, 0);
  const basePrice = a1Only
    ? A1_TEIL3_PRICE
    : selectedCourses.reduce((sum, { part, course }) => sum + getCoursePrice(course, part), 0);
  const savings = Math.max(0, originalBasePrice - basePrice);
  // 3 % Aufschlag bei Online-Zahlung (Stripe-Gebühren), auf 5 Rappen gerundet
  const ONLINE_FEE_RATE = 0.03;
  const isOnlinePayment = paymentMethod === "stripe";
  const totalPrice = isOnlinePayment ? Math.round(basePrice * (1 + ONLINE_FEE_RATE) * 20) / 20 : basePrice;
  const onlineFee = Math.round((totalPrice - basePrice) * 100) / 100;
  const allPartsSelected = a1Only ? !!selections[3] : (selections[1] && selections[2] && selections[3]);

  // Filter courses: hide past dates, enforce chronological order, one course per day
  const getFilteredCourses = (part: number): CourseDate[] => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const courses = (coursesData[part] || [])
      .filter(c => parseCourseDate(c.date) >= today)
      .sort((a, b) => parseCourseDate(a.date).getTime() - parseCourseDate(b.date).getTime());

    // Collect already-selected dates from other parts (one course per day rule)
    const usedDates = new Set(
      Object.entries(selections)
        .filter(([p, v]) => v !== null && parseInt(p) !== part)
        .map(([, v]) => v!.date)
    );

    if (part === 1) {
      return courses.filter(c => !usedDates.has(c.date));
    }
    const prevSelected = selections[part - 1];
    if (!prevSelected) return courses.filter(c => !usedDates.has(c.date));
    const prevDate = parseCourseDate(prevSelected.date);
    return courses.filter(c => parseCourseDate(c.date) > prevDate && !usedDates.has(c.date));
  };

  return (
    <div className="min-h-screen bg-background">
      <Seo
        title="Motorrad-Grundkurs buchen Wettingen | Fahrschule me"
        description="Motorrad-Grundkurs (MGK) Teil 1, 2 und 3 direkt online buchen. Freie Plätze in Wettingen anzeigen und sofort reservieren."
        path="/grundkurs"
      />
      <SiteHeader />


      <div className="max-w-5xl mx-auto px-6 pt-10 pb-20">
        {/* Title */}
        <div className="text-center mb-2">
          <h1 className="text-3xl md:text-4xl font-heading font-bold text-foreground mb-2">
            {a1Only ? "MGK Teil 3 für A1-Inhaber buchen" : "Motorrad-Grundkurs in Wettingen buchen"}
          </h1>
          <p className="text-primary text-xs font-semibold uppercase tracking-wider mb-1">
            {a1Only ? "Nur Kursteil 3 – Pauschalpreis CHF 250.00" : "Motorrad Grundkursdaten / Anmeldung"}
          </p>
          <p className="text-sm text-muted-foreground">
            {a1Only
              ? "Dieser Buchungsweg ist ausschliesslich für Fahrschüler, die bereits im Besitz der Kategorie A1 sind."
              : "+++Die Kursteile müssen unbedingt in der richtigen Reihenfolge absolviert werden+++"}
          </p>
          {!a1Only && (
            <div className="mt-4 flex justify-center">
              <Link
                to="/grundkurs/?a1=1"
                className="inline-flex items-center gap-2 bg-primary text-primary-foreground px-5 py-3 rounded-[var(--radius-inline)] font-semibold hover:bg-primary/90 transition-colors"
              >
                🏍️ Bereits im Besitz von A1? Nur Teil 3 buchen – CHF 250
              </Link>
            </div>
          )}

        </div>

        {isPromotionActive(promotion) && (
          <div
            className="relative overflow-hidden border border-primary/30 bg-primary/5 p-4 text-center mb-6"
            style={{ borderRadius: "3px" }}
          >
            <div
              aria-hidden
              className="absolute inset-0 opacity-10"
              style={{
                backgroundImage: "radial-gradient(circle at 1px 1px, hsl(var(--primary)) 1px, transparent 0)",
                backgroundSize: "20px 20px",
              }}
            />
            <div className="relative flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-3">
              <span className="inline-flex items-center gap-1.5 bg-primary text-primary-foreground text-[10px] font-heading font-bold uppercase tracking-widest px-2.5 py-1" style={{ borderRadius: "3px" }}>
                <Sparkles className="w-3 h-3" />
                {promotion?.badge || "AKTION"}
              </span>
              <span className="text-sm font-body text-foreground">
                <strong className="font-heading">{promotion?.title}</strong>
                {promotion?.description && (
                  <span className="text-muted-foreground"> — {promotion.description}</span>
                )}
              </span>
            </div>
          </div>
        )}

        <div className="bg-primary/5 border border-primary/10 rounded-[var(--radius-inline)] p-3 text-center mb-8">
          <p className="text-sm text-muted-foreground">
            <strong className="text-foreground">Keine passenden Kursdaten gefunden???</strong> Kursteil 3 bis 50 cm³ auf Anfrage!
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Melde dich bei uns, und wir versuchen die für dich passenden Termine individuell zusammenzustellen.
          </p>
        </div>

        {!a1Only && (
          <>
            {/* Part 1 - Always visible */}
            <CourseSection
              partNum={1}
              courses={getFilteredCourses(1)}
              selected={selections[1]}
              onSelect={(course) => selectCourse(1, course)}
              loading={loadingPart === 1 || !mounted}
              promotion={promotion}
            />

            {/* Part 2 - Always visible so customers can browse all dates */}
            <div ref={part2Ref} className="mt-10">
              <CourseSection
                partNum={2}
                courses={getFilteredCourses(2)}
                selected={selections[2]}
                onSelect={(course) => selectCourse(2, course)}
                loading={loadingPart === 2 || !mounted}
                requiresPrev={!selections[1]}
                promotion={promotion}
              />
            </div>
          </>
        )}

        {/* Part 3 - Always visible so customers can browse all dates */}
        <div ref={part3Ref} className={a1Only ? "" : "mt-10"}>
          <CourseSection
            partNum={3}
            courses={getFilteredCourses(3)}
            selected={selections[3]}
            onSelect={(course) => selectCourse(3, course)}
            loading={loadingPart === 3 || !mounted}
            requiresPrev={!a1Only && !selections[2]}
            priceOverride={a1Only ? A1_TEIL3_PRICE : undefined}
            promotion={promotion}
          />
        </div>



        {/* Confirmation form - Shown after all 3 parts selected */}
        <AnimatePresence>
          {allPartsSelected && (
            <motion.div
              ref={formRef}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.4 }}
            >
              <div className="mt-10">
                <h2 className="text-2xl font-bold font-heading text-primary mb-6 flex items-center gap-2">
                  ✅ Buchung bestätigen
                </h2>

                {/* Summary */}
                <div className="bg-card border border-border rounded-[var(--radius-inline)] p-5 mb-6">
                  <h3 className="font-semibold text-foreground mb-4">Ihre gewählten Kurstermine:</h3>
                  <div className="space-y-4">
                    {selectedCourses.map(({ part, course }) => {
                      const original = a1Only && part === 3 ? A1_TEIL3_PRICE : course.price;
                      const discounted = getCoursePrice(course, part);
                      const hasDiscount = discounted < original;
                      return (
                        <div key={part}>
                          <div className="bg-primary text-primary-foreground text-center py-1.5 rounded-[var(--radius-inline)] text-sm font-semibold mb-2">
                            MGK Teil {part}
                          </div>
                          <div className="space-y-0.5">
                            <p className="text-sm text-muted-foreground">📅 {course.date} &nbsp; 🕐 {course.time}</p>
                            <p className="text-sm text-muted-foreground">📍 {course.location}</p>
                            <div className="flex items-baseline gap-2 flex-wrap">
                              <span className="font-bold text-primary">CHF {discounted.toFixed(2)}</span>
                              {hasDiscount && (
                                <>
                                  <span className="text-sm text-muted-foreground line-through">CHF {original.toFixed(2)}</span>
                                  <span className="inline-flex items-center gap-1 bg-primary text-primary-foreground text-[9px] font-heading font-bold uppercase tracking-wider px-1.5 py-0.5" style={{ borderRadius: "3px" }}>
                                    <Tag className="w-2.5 h-2.5" /> Aktion
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="border-t border-border mt-4 pt-4 text-right space-y-1">
                    {savings > 0 && (
                      <p className="text-sm text-primary font-semibold">
                        Du sparst dank Aktion: <span className="font-bold">CHF {savings.toFixed(2)}</span>
                      </p>
                    )}
                    {onlineFee > 0 && (
                      <>
                        <p className="text-sm text-muted-foreground">
                          Zwischensumme: <span className="font-semibold text-foreground">CHF {basePrice.toFixed(2)}</span>
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Online-Zahlungsgebühr (3 %): <span className="font-semibold text-foreground">CHF {onlineFee.toFixed(2)}</span>
                        </p>
                      </>
                    )}
                    <p className="text-sm text-muted-foreground">
                      Gesamtbetrag: <span className="text-2xl font-bold text-foreground">CHF {totalPrice.toFixed(2)}</span>
                    </p>
                  </div>

                </div>

                {/* Personal Details */}
                <div className="bg-muted/50 rounded-[var(--radius-inline)] p-6">
                  <h3 className="font-semibold text-primary mb-4">Persönliche Daten</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Label className="text-sm font-medium">Vorname <span className="text-destructive">*</span></Label>
                      <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="Max" className="mt-1" />
                      {errors.firstName && <p className="text-xs text-destructive mt-1">{errors.firstName}</p>}
                    </div>
                    <div>
                      <Label className="text-sm font-medium">Nachname <span className="text-destructive">*</span></Label>
                      <Input value={lastName} onChange={(e) => setLastName(e.target.value)} placeholder="Muster" className="mt-1" />
                      {errors.lastName && <p className="text-xs text-destructive mt-1">{errors.lastName}</p>}
                    </div>
                    <div>
                      <Label className="text-sm font-medium">E-Mail <span className="text-destructive">*</span></Label>
                      <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="max@example.com" className="mt-1" />
                      {errors.email && <p className="text-xs text-destructive mt-1">{errors.email}</p>}
                    </div>
                    <div>
                      <Label className="text-sm font-medium">Telefon <span className="text-destructive">*</span></Label>
                      <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+41 79 123 45 67" className="mt-1" />
                      {errors.phone && <p className="text-xs text-destructive mt-1">{errors.phone}</p>}
                    </div>
                    <div className="sm:col-span-2">
                      <Label className="text-sm font-medium">Strasse & Nr. <span className="text-destructive">*</span></Label>
                      <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Musterstrasse 1" className="mt-1" />
                      {errors.address && <p className="text-xs text-destructive mt-1">{errors.address}</p>}
                    </div>
                    <div>
                      <Label className="text-sm font-medium">PLZ <span className="text-destructive">*</span></Label>
                      <Input value={postalCode} onChange={(e) => setPostalCode(e.target.value)} placeholder="5400" className="mt-1" />
                      {errors.postalCode && <p className="text-xs text-destructive mt-1">{errors.postalCode}</p>}
                    </div>
                    <div>
                      <Label className="text-sm font-medium">Stadt <span className="text-destructive">*</span></Label>
                      <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Baden" className="mt-1" />
                      {errors.city && <p className="text-xs text-destructive mt-1">{errors.city}</p>}
                    </div>
                    <div>
                      <Label className="text-sm font-medium">Geburtsdatum <span className="text-destructive">*</span></Label>
                      <Input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className="mt-1" />
                      {errors.birthDate && <p className="text-xs text-destructive mt-1">{errors.birthDate}</p>}
                    </div>
                    <div>
                      <Label className="text-sm font-medium">FA-Nummer (Lernfahrausweis-Nr.) <span className="text-destructive">*</span></Label>
                      <Input value={faNumber} onChange={(e) => setFaNumber(e.target.value)} placeholder="z.B. CH-1234567890" maxLength={30} className="mt-1" />
                      <details className="mt-2 group">
                        <summary className="text-xs text-primary cursor-pointer hover:underline list-none flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" />
                          <span>Wo finde ich die FA-Nummer?</span>
                        </summary>
                        <div className="mt-2 p-2 bg-muted/40 border border-border" style={{ borderRadius: "3px" }}>
                          <p className="text-xs text-muted-foreground mb-2">
                            Auf deinem Lernfahrausweis (LFA) oben rechts – gelb markiert im Beispiel.
                          </p>
                          <a href={LFA_MUSTER_URL} target="_blank" rel="noopener noreferrer">
                            <img
                              src={LFA_MUSTER_URL}
                              alt="Muster Lernfahrausweis mit markierter FA-Nummer"
                              className="w-full max-w-md border border-border"
                              style={{ borderRadius: "3px" }}
                              loading="lazy"
                            />
                          </a>
                        </div>
                      </details>
                      {errors.faNumber && <p className="text-xs text-destructive mt-1">{errors.faNumber}</p>}
                    </div>
                    <div>
                      <Label className="text-sm font-medium">Kategorie</Label>
                      <Select value={category} onValueChange={setCategory}>
                        <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="A1 bis 125ccm">A1 bis 125ccm</SelectItem>
                          <SelectItem value="A2 35 kW">A2 35 kW</SelectItem>
                          <SelectItem value="A offen">A offen</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="mt-6">
                    <h3 className="font-semibold text-primary mb-3 flex items-center gap-2">
                      <CreditCard className="w-4 h-4" /> Zahlungsart wählen
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {([
                        { id: "barzahlung", label: "Barzahlung", desc: "Vor Ort beim 1. Kurstag – ohne Aufschlag" },
                        { id: "stripe", label: "Online bezahlen", desc: "Karte / TWINT / Klarna via Stripe (+3 % Gebühr)" },
                        { id: "ueberweisung", label: "Überweisung", desc: "Rechnung per E-Mail – ohne Aufschlag" },
                      ] as const).map((opt) => {
                        const active = paymentMethod === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setPaymentMethod(opt.id)}
                            className={`text-left border-2 p-3 transition-colors ${active ? "border-primary bg-primary/5" : "border-border hover:border-primary/40 bg-card"}`}
                            style={{ borderRadius: "3px" }}
                          >
                            <p className="font-heading font-bold text-sm text-foreground uppercase">{opt.label}</p>
                            <p className="text-xs text-muted-foreground mt-1">{opt.desc}</p>
                          </button>
                        );
                      })}
                    </div>
                    {paymentMethod === "stripe" ? (
                      <p className="text-xs text-muted-foreground mt-3">Bei Online-Zahlung wird eine Bearbeitungsgebühr von 3 % erhoben. Nach dem Absenden wirst du in einem neuen Tab zu Stripe weitergeleitet.</p>
                    ) : (
                      <p className="text-xs text-muted-foreground mt-3">Deine Buchung wird sofort bestätigt. Die Zahlungsinformationen erhältst du per E-Mail.</p>
                    )}
                  </div>
                </div>

                {a1Only && (
                  <div className="mt-6 p-4 border-2 border-primary/40 bg-primary/5" style={{ borderRadius: "3px" }}>
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={a1Confirmed}
                        onChange={(e) => setA1Confirmed(e.target.checked)}
                        className="mt-1 w-5 h-5 accent-primary"
                      />
                      <span className="text-sm text-foreground">
                        Ich bestätige verbindlich, dass ich bereits im Besitz der Führerausweis-Kategorie <strong>A1</strong> bin
                        und nur den Kursteil 3 absolvieren muss. Bei falschen Angaben kann die Buchung storniert werden.
                      </span>
                    </label>
                  </div>
                )}

                {/* AGB / Datenschutz */}
                <div className="mt-8 p-4 border-2 border-border bg-muted/30" style={{ borderRadius: "3px" }}>
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={termsAccepted}
                      onChange={(e) => setTermsAccepted(e.target.checked)}
                      className="mt-1 w-5 h-5 accent-primary"
                      aria-required="true"
                    />
                    <span className="text-sm text-foreground">
                      Ich habe die <Link to="/agb/" target="_blank" className="text-primary underline hover:no-underline">AGB</Link> und die{" "}
                      <Link to="/datenschutz/" target="_blank" className="text-primary underline hover:no-underline">Datenschutzerklärung</Link>{" "}
                      gelesen und akzeptiere sie. <span className="text-destructive">*</span>
                    </span>
                  </label>
                  <p className="text-xs text-muted-foreground mt-3">
                    Deine Daten (Name, Adresse, E-Mail, Telefon, Geburtsdatum) werden ausschliesslich zur Abwicklung
                    deiner Kursbuchung verarbeitet – gemäss unserer{" "}
                    <Link to="/datenschutz/" target="_blank" className="text-primary underline hover:no-underline">Datenschutzerklärung</Link>.
                  </p>
                </div>

                {/* Submit */}
                <div className="flex justify-end mt-8">
                  <Button
                    onClick={handleSubmit}
                    disabled={isSubmitting || (a1Only && !a1Confirmed) || !termsAccepted}
                    className="gap-2 px-8 py-3 text-lg"
                  >
                    {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    {paymentMethod === "stripe" ? "Weiter zur Zahlung" : "Jetzt verbindlich buchen"}
                  </Button>
                </div>

              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="mt-12 pt-8 border-t border-border">
          {/* Der Text bleibt im HTML (Suchmaschinen), ist nur optisch eingeklappt */}
          <div
            id="grundkurs-infos"
            className={`relative overflow-hidden transition-[max-height] duration-500 ${infoOpen ? "max-h-[2000px]" : "max-h-48"}`}
          >
          <section className="font-body text-muted-foreground space-y-4 my-8">
            <h2 className="text-xl font-heading font-bold text-foreground">Motorrad-Grundkurs: vor der Anmeldung</h2>
            <p>Den Motorrad-Grundkurs in Wettingen buchst du über die Auswahl der Kursteile und Termine auf dieser Seite. Prüfe zuerst, welche Teile du für deine Ausbildung benötigst.</p>
            <p>Die Kursteile müssen in der richtigen Reihenfolge absolviert werden. Plane deine Termine deshalb zusammen und achte darauf, dass du an allen ausgewählten Tagen teilnehmen kannst.</p>
            <p>Für die Anmeldung hältst du deine persönlichen Angaben bereit und kontrollierst vor dem Abschluss die ausgewählten Kursteile und Kursdaten. Lies auch die Buchungs- und Absagebedingungen.</p>
            <p>Wenn du bereits einen Führerausweis besitzt oder dir bei der Auswahl unsicher bist, kläre die passenden Kursteile vorab mit der Fahrschule. Der gesonderte Buchungsweg für A1-Inhaber ist auf dieser Seite gekennzeichnet.</p>
          </section>

          <section className="font-body text-muted-foreground space-y-3 my-8">
            <h2 className="text-xl font-heading font-bold text-foreground">Welche Kursteile sind aufgeführt?</h2>
            <p>Die reguläre Kursübersicht gliedert den Motorrad-Grundkurs in Teil 1, Teil 2 und Teil 3. Die auf der Website aufgeführten Teile umfassen jeweils vier Stunden. Die Anmeldung zeigt die dazugehörigen Termine und Preise. Prüfe deine Auswahl vor dem Abschluss und nutze bei Fragen zu bereits absolvierten Kursteilen den Kontakt zur Fahrschule.</p>
          </section>

          <section className="font-body text-muted-foreground space-y-4 my-8">
            <h2 className="text-xl font-heading font-bold text-foreground">Dein Motorrad-Grundkurs in Wettingen</h2>
            <p>Der Grundkurs gehört zur Ausbildung auf dem Weg zum Motorradführerschein. Bei uns besuchst du ihn in Wettingen in drei Teilen mit jeweils vier Stunden Praxis. Du lernst, dein Motorrad im Verkehr sicher zu bedienen, und übst Situationen, auf die es später in der Führerprüfung ankommt.</p>
            <p>Wir arbeiten in kleinen Gruppen. So bleibt genug Zeit für Rückfragen und persönliche Hinweise.</p>

            <h3 className="text-lg font-heading font-bold text-foreground pt-2">Das solltest du vorher wissen</h3>
            <p>Der Grundkurs ersetzt keine Fahrlektionen. Du solltest dein Fahrzeug schon vor dem ersten Kurstag bedienen und dich im Strassenverkehr sicher bewegen können. Nimm deinen Lernfahrausweis mit und plane Helm und passende Schutzausrüstung ein. Weitere Bedingungen findest du in den <Link to="/agb/" className="text-primary underline">AGB</Link>.</p>

            <h3 className="text-lg font-heading font-bold text-foreground pt-2">Welche Kategorie passt zu dir?</h3>
            <p>Welche Kursvariante für dich gilt, hängt von deiner Kategorie und deinem Lernfahrausweis ab. Einen Überblick über die Kategorien findest du auf der Seite <Link to="/motorrad/" className="text-primary underline">Motorradführerschein</Link>. Bist du bereits im Besitz der Kategorie A1, nutze den gesonderten Buchungsweg für Teil 3 weiter oben.</p>

          </section>
            {!infoOpen && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-background to-transparent" aria-hidden="true" />
            )}
          </div>
          <div className="text-center">
            <button
              type="button"
              onClick={() => setInfoOpen((v) => !v)}
              aria-expanded={infoOpen}
              aria-controls="grundkurs-infos"
              className="inline-flex items-center gap-2 px-5 py-2 border-2 border-primary text-primary font-heading font-bold text-sm uppercase tracking-wide hover:bg-primary hover:text-primary-foreground transition-colors"
              style={{ borderRadius: "3px" }}
            >
              {infoOpen ? "Weniger anzeigen" : "Mehr lesen"}
              <ChevronDown className={`w-4 h-4 transition-transform ${infoOpen ? "rotate-180" : ""}`} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CourseSection({
  partNum,
  courses,
  selected,
  onSelect,
  loading,
  requiresPrev = false,
  priceOverride,
  promotion,
}: {
  partNum: number;
  courses: CourseDate[];
  selected: CourseDate | null;
  onSelect: (course: CourseDate) => void;
  loading: boolean;
  requiresPrev?: boolean;
  priceOverride?: number;
  promotion?: Promotion | null;
}) {
  return (
    <div>
      <h2 className="text-2xl font-bold font-heading text-primary mb-1 flex items-center gap-2">
        🏍️ MGK Teil {partNum} – {requiresPrev ? "Übersicht" : "Datum wählen"}
        {selected && <Check className="w-5 h-5 text-primary" />}
      </h2>
      <p className="text-sm text-muted-foreground mb-6">
        {partNum === 1
          ? "Wählen Sie Ihren Wunschtermin für den ersten Kursteil."
          : requiresPrev
            ? `Alle verfügbaren Termine für Teil ${partNum}. Bitte zuerst Teil ${partNum - 1} auswählen, um buchen zu können.`
            : `Teil ${partNum} muss nach Teil ${partNum - 1} stattfinden.`}
      </p>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
          <span className="ml-2 text-muted-foreground">Kursdaten werden geladen...</span>
        </div>
      ) : courses.length === 0 ? (
        <p className="text-sm text-muted-foreground flex items-center gap-2 py-8">
          <AlertCircle className="w-4 h-4" /> Keine verfügbaren Termine gefunden.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {courses.map((course) => {
            const isSelected = selected?.id === course.id;
            const isFull = course.spotsAvailable <= 0;

            if (isFull) {
              return (
                <div
                  key={course.id}
                  className="text-left bg-muted/40 rounded-[var(--radius-inline)] border-2 border-dashed border-border p-4 opacity-90"
                >
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{weekdayFromDate(course.date)}</p>

                  <p className="font-bold text-muted-foreground text-lg font-heading line-through">{course.date}</p>
                  <div className="mt-2 space-y-1">
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <Clock className="w-3 h-3" /> {course.time}
                    </p>
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <MapPin className="w-3 h-3" /> {course.location}
                    </p>
                  </div>
                  <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full mt-3 bg-destructive/15 text-destructive">
                    Ausgebucht
                  </span>
                </div>
              );
            }

            const disabled = requiresPrev;
            return (
              <motion.button
                key={course.id}
                whileHover={disabled ? undefined : { scale: 1.02 }}
                whileTap={disabled ? undefined : { scale: 0.98 }}
                disabled={disabled}
                onClick={() => !disabled && onSelect(course)}
                title={disabled ? `Bitte zuerst Teil ${partNum - 1} auswählen` : undefined}
                className={`text-left bg-card rounded-[var(--radius-inline)] border-2 p-4 transition-colors ${
                  isSelected
                    ? "border-primary bg-primary/5"
                    : disabled
                      ? "border-border opacity-60 cursor-not-allowed"
                      : "border-border hover:border-primary/30"
                }`}
              >
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{weekdayFromDate(course.date)}</p>
                <p className="font-bold text-foreground text-lg font-heading">{course.date}</p>
                <div className="mt-2 space-y-1">
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <Clock className="w-3 h-3" /> {course.time}
                  </p>
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <MapPin className="w-3 h-3" /> {course.location}
                  </p>
                  {course.instructor && (
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <User className="w-3 h-3" /> {course.instructor}
                    </p>
                  )}
                </div>
                {(() => {
                  const original = priceOverride ?? course.price;
                  const discounted = priceOverride ?? (isPromotionActive(promotion) && promotion?.discount_price != null ? promotion.discount_price : course.price);
                  const hasDiscount = discounted < original;
                  return (
                    <div className="mt-3 flex items-baseline gap-2 flex-wrap">
                      <span className="font-bold text-primary">CHF {discounted.toFixed(2)}</span>
                      {hasDiscount && (
                        <>
                          <span className="text-sm text-muted-foreground line-through">CHF {original.toFixed(2)}</span>
                          <span className="inline-flex items-center gap-1 bg-primary text-primary-foreground text-[9px] font-heading font-bold uppercase tracking-wider px-1.5 py-0.5" style={{ borderRadius: "3px" }}>
                            <Tag className="w-2.5 h-2.5" /> Aktion
                          </span>
                        </>
                      )}
                    </div>
                  );
                })()}
                <span className={`inline-block text-[10px] font-semibold px-2.5 py-1 rounded-full mt-1.5 ${
                  course.spotsAvailable <= 2 ? "bg-destructive text-destructive-foreground" : "bg-success text-success-foreground"
                }`}>
                  {course.spotsAvailable} {course.spotsAvailable === 1 ? "Platz" : "Plätze"} frei
                </span>
              </motion.button>
            );
          })}
        </div>
      )}
    </div>
  );
}


