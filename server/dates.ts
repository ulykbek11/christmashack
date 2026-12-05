export function todayAlmaty(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty" }).format(now);
}

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, (month || 1) - 1, day || 1));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function almatyMorning(isoDate: string): string {
  return `${isoDate}T09:00:00+05:00`;
}

export function defaultGiftDate(now = new Date()): string {
  const today = todayAlmaty(now);
  const year = Number(today.slice(0, 4));
  const end = `${year}-12-31`;
  return today <= end ? end : `${year + 1}-12-31`;
}
