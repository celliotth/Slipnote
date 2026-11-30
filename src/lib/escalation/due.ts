export function escalationFireKey(localDate: string, localTime: string): string {
  return `${localDate}T${localTime}`;
}

export function escalationDue(input: {
  enabled: boolean;
  localTime: string;
  timeZone: string;
  now: Date;
}): { due: boolean; fireKey: string; localDate: string } {
  if (!input.enabled) return { due: false, fireKey: "", localDate: "" };
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: input.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(input.now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const localDate = `${get("year")}-${get("month")}-${get("day")}`;
  const localNow = `${get("hour")}:${get("minute")}`;
  const fireKey = escalationFireKey(localDate, input.localTime);
  const due = localNow >= input.localTime && localNow < bumpMinute(input.localTime);
  return { due, fireKey, localDate };
}

function bumpMinute(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = (h ?? 0) * 60 + (m ?? 0) + 15;
  const nh = Math.floor(total / 60) % 24;
  const nm = total % 60;
  return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
}