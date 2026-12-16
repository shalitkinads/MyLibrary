/** Dates retain their precision: YYYY, YYYY-MM-DD, or null (unknown). */
export function isLifeDate(value: string): boolean {
  if (/^\d{4}$/.test(value)) return Number(value) >= 1;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}
export function lifeDatesInOrder(birth?: string | null, death?: string | null): boolean {
  if (!birth || !death) return true;
  const earliestBirth = birth.length === 4 ? `${birth}-01-01` : birth;
  const latestDeath = death.length === 4 ? `${death}-12-31` : death;
  return earliestBirth <= latestDeath;
}
export function formatLifeDate(value: string): string {
  if (value.length === 4) return value;
  const [year, month, day] = value.split('-');
  return `${day}.${month}.${year}`;
}
/** Empty input is unknown; undefined marks incomplete or invalid input. */
export function parseLifeDateInput(value: string): string | null | undefined {
  const text = value.trim();
  if (!text) return null;
  const parts = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text);
  const date = parts ? `${parts[3]}-${parts[2].padStart(2, '0')}-${parts[1].padStart(2, '0')}` : text;
  return isLifeDate(date) ? date : undefined;
}
/** Preserve unfinished text in the draft; an existing year retains its precision. */
export function formatLifeDateInput(value?: string | null): string {
  if (!value) return '';
  return isLifeDate(value) ? formatLifeDate(value) : value;
}
export function formatLifeDates(birth?: string | null, death?: string | null): string {
  if (birth && death) return `${formatLifeDate(birth)} — ${formatLifeDate(death)}`;
  if (birth) return `Рождение: ${formatLifeDate(birth)}`;
  if (death) return `Смерть: ${formatLifeDate(death)}`;
  return '';
}
