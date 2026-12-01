/** Fuso do produto: America/São_Paulo, fixo em -03:00 (sem horário de verão desde 2019). */
const OFFSET_MINUTES = -180;
const OFFSET_LABEL = '-03:00';

function shifted(date: Date): Date {
  return new Date(date.getTime() + OFFSET_MINUTES * 60_000);
}

/** "2026-12-05T21:00:00-03:00" */
export function toIsoWithOffset(date: Date): string {
  return shifted(date).toISOString().slice(0, 19) + OFFSET_LABEL;
}

/** Valor para <input type="datetime-local">: "2026-12-05T21:00" */
export function toDatetimeLocal(date: Date): string {
  return shifted(date).toISOString().slice(0, 16);
}

/** "05/12/2026 21:00" */
export function formatDateTime(date: Date): string {
  const s = shifted(date).toISOString();
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 16)}`;
}

/** Aceita "AAAA-MM-DDTHH:MM" (ou com segundos), interpretado em -03:00. */
export function parseLocalDateTime(value: string | undefined): Date | null {
  const v = (value ?? '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(v);
  if (!m) return null;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? '00'}${OFFSET_LABEL}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "R$ 1.234,56" (espaço normal). */
export function formatBRL(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}R$ ${reais},${String(abs % 100).padStart(2, '0')}`;
}

/** Valor do formulário em reais → centavos. Aceita "100", "100,5", "100,00", "100.00", "1.234,56", "R$ 10". */
export function parseReais(value: string | undefined): number | null {
  let v = (value ?? '').replace(/R\$/i, '').replace(/\s/g, '');
  if (!v) return null;
  if (v.includes(',')) v = v.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  return Math.round(Number(v) * 100);
}
