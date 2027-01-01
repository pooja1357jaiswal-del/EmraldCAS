"use client";

import { useEffect, useState } from "react";
import { CalendarDays, CheckCircle2, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MEETING_TYPES } from "@/lib/meetings/types";

type Slot = { startAt: string; endAt: string; label: string };

export function PublicBookingForm({ slug }: { slug: string }) {
  const [date, setDate] = useState("");

  useEffect(() => {
    const id = setTimeout(() => {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      setDate(d.toISOString().slice(0, 10));
    }, 0);
    return () => clearTimeout(id);
  }, []);
  const [meta, setMeta] = useState<{
    title: string;
    description: string | null;
    meetingType: string;
    durationMinutes: number;
    timezone: string;
  } | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!date) return;
    let active = true;

    async function loadSlots() {
      try {
        const res = await fetch(
          `/api/meetings/public-booking?slug=${encodeURIComponent(slug)}&date=${encodeURIComponent(date)}`,
        );
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Unable to load available slots.");
        if (!active) return;
        setMeta({
          title: json.title,
          description: json.description,
          meetingType: json.meetingType,
          durationMinutes: json.durationMinutes,
          timezone: json.timezone,
        });
        setSlots(json.slots ?? []);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load availability.");
        setSlots([]);
      } finally {
        if (active) setLoadingSlots(false);
      }
    }

    void loadSlots();
    return () => {
      active = false;
    };
  }, [slug, date]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedSlot) {
      setError("Please select an available time slot.");
      return;
    }

    setSubmitting(true);
    setError(null);
    const fd = new FormData(e.currentTarget);

    try {
      const res = await fetch("/api/meetings/public-booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          startAt: selectedSlot,
          prospectName: String(fd.get("prospectName") ?? ""),
          businessName: String(fd.get("businessName") ?? ""),
          email: String(fd.get("email") ?? ""),
          phone: String(fd.get("phone") ?? ""),
          meetingType: String(fd.get("meetingType") ?? meta?.meetingType ?? "discovery"),
          description: String(fd.get("description") ?? ""),
          honeypot: String(fd.get("website_check") ?? ""),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Booking failed.");
      setSubmittedMessage(json.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Booking failed.");
    } finally {
      setSubmitting(false);
    }
  }

  if (submittedMessage) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border bg-card/80 p-8 text-center shadow-sm backdrop-blur">
        <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-primary" />
        <h1 className="text-xl font-semibold">Request Received</h1>
        <p className="mt-2 text-sm text-muted-foreground">{submittedMessage}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-6 rounded-2xl border bg-card/80 p-6 shadow-sm backdrop-blur md:grid-cols-[1fr_1.2fr] md:p-8">
      <div className="space-y-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            EMRALD CAS Scheduling
          </p>
          <h1 className="mt-1 text-2xl font-semibold">
            {meta?.title ?? "Book a Meeting"}
          </h1>
          {meta?.description ? (
            <p className="mt-2 text-sm text-muted-foreground">{meta.description}</p>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            {meta?.durationMinutes ?? 30} min
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5" />
            {meta?.timezone ?? "Asia/Kolkata"}
          </span>
        </div>

        <div className="space-y-2">
          <Label htmlFor="booking-date">Select a date</Label>
          <Input
            id="booking-date"
            type="date"
            value={date}
            onChange={(e) => {
              setLoadingSlots(true);
              setSelectedSlot("");
              setError(null);
              setDate(e.target.value);
            }}
          />
        </div>

        <div className="space-y-2">
          <Label>Available slots</Label>
          {loadingSlots ? (
            <p className="text-xs text-muted-foreground">Loading availability...</p>
          ) : slots.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No slots available on this date. Try another day.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {slots.map((slot) => (
                <button
                  key={slot.startAt}
                  type="button"
                  onClick={() => setSelectedSlot(slot.startAt)}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                    selectedSlot === slot.startAt
                      ? "border-primary bg-primary text-primary-foreground"
                      : "hover:border-primary/50 hover:bg-muted/60"
                  }`}
                >
                  {slot.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3 border-t pt-4 md:border-l md:border-t-0 md:pl-6 md:pt-0">
        {error ? (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        ) : null}

        {/* Hidden honeypot field */}
        <input
          type="text"
          name="website_check"
          tabIndex={-1}
          autoComplete="off"
          className="hidden"
          aria-hidden="true"
        />

        <div className="space-y-1.5">
          <Label htmlFor="prospectName">Your name *</Label>
          <Input id="prospectName" name="prospectName" required placeholder="Full name" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="businessName">Business name *</Label>
          <Input id="businessName" name="businessName" required placeholder="Company or clinic name" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email *</Label>
            <Input id="email" name="email" type="email" required placeholder="you@company.com" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="phone">Phone</Label>
            <Input id="phone" name="phone" placeholder="+91 ..." />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="meetingType">Meeting type</Label>
          <select
            id="meetingType"
            name="meetingType"
            defaultValue={meta?.meetingType ?? "discovery"}
            className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
          >
            {MEETING_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="description">Short description / goals</Label>
          <Textarea
            id="description"
            name="description"
            rows={3}
            placeholder="Briefly share what you would like to discuss."
          />
        </div>
        <Button type="submit" disabled={submitting || !selectedSlot} className="w-full">
          {submitting ? "Submitting request..." : "Request Meeting"}
        </Button>
      </form>
    </div>
  );
}
