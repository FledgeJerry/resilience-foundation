import { parseDay } from "@/lib/finance";

// Validates a time-entry form body.
export function readTime(b: Record<string, unknown>) {
  const date = parseDay(b.date);
  if (!date) return { error: "Enter a valid date" } as const;
  const hours = Number(b.hours);
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24) return { error: "Hours must be between 0 and 24" } as const;
  const activity = typeof b.activity === "string" ? b.activity.trim() : "";
  if (!activity) return { error: "Choose what the work was" } as const;
  const notes = typeof b.notes === "string" && b.notes.trim() ? b.notes.trim().slice(0, 500) : null;
  return { data: { date, hours: Math.round(hours * 100) / 100, activity: activity.slice(0, 80), notes } } as const;
}
