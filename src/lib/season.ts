// Modo Navidad: se activa solo entre estas fechas (hora de Argentina), todos los años.
const START = { month: 12, day: 16 };
const END = { month: 1, day: 10 };

export function isChristmas(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Argentina/Buenos_Aires', month: 'numeric', day: 'numeric' }).formatToParts(now);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const day = Number(parts.find((p) => p.type === 'day')?.value);
  const md = month * 100 + day;
  return md >= START.month * 100 + START.day || md <= END.month * 100 + END.day;
}
