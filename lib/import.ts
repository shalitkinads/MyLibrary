import ExcelJS from 'exceljs';
import type { ImportRow, Reading, EditionStatus } from './types';
import { duplicateKey, normalize } from './validation';
export function mapColor(argb?: string): { reading: Reading; status: EditionStatus | 'unknown' } {
  const rgb = argb?.slice(-6).toUpperCase();
  if (!rgb || ['FFFFFF','00000000'].includes(rgb)) return { reading: 'unread', status: 'wanted' };
  if (['9FC5E8','A4C2F4'].includes(rgb)) return { reading: 'unread', status: 'owned' };
  if (rgb === 'D9EAD3') return { reading: 'read', status: 'wanted' };
  if (rgb === '6AA84F') return { reading: 'read', status: 'owned' };
  return { reading: 'unknown', status: 'unknown' };
}
function cellText(value: ExcelJS.CellValue): string {
  if (value == null) return '';
  if (value instanceof Date) return String(value.getFullYear());
  if (typeof value === 'object') {
    if ('richText' in value) return value.richText.map(t => t.text).join('').trim();
    if ('text' in value) return String(value.text).trim();
    if ('result' in value) return cellText(value.result as ExcelJS.CellValue);
    return '';
  }
  return String(value).trim();
}
export async function parseWorkbook(buffer: Buffer): Promise<ImportRow[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as never);
  const rows: ImportRow[] = []; const seen = new Map<string,string>();
  workbook.eachSheet(sheet => {
    sheet.eachRow((row, number) => {
      const text = (i: number) => cellText(row.getCell(i).value);
      if (number === 1 && normalize(text(1)) === 'автор') return;
      const all: string[] = []; row.eachCell(cell => { const t=cellText(cell.value); if(t) all.push(t); });
      if (!all.length) return;
      const author = text(1), title = text(2), warnings: string[] = [];
      const authors = author ? author.split(/;|\n/).map(s => s.trim()).filter(Boolean) : [];
      const notes = text(7);
      const linkCell = row.getCell(7).value;
      const href = linkCell && typeof linkCell === 'object' && 'hyperlink' in linkCell ? String(linkCell.hyperlink) : notes.match(/https?:\/\/[^\s,]+/)?.[0] || '';
      if (!title) warnings.push('Нет названия; требуется разбор');
      if (!authors.length) warnings.push('Не указан автор');
      if (/[;\n]| и |\band\b/i.test(author)) warnings.push('Проверьте разделение нескольких авторов');
      if (/стать|комплект|набор|собрание сочинений/i.test(`${title} ${notes}`)) warnings.push('Возможная статья или комплект');
      if (!title && all.length) warnings.push('Отдельная заметка или ссылка');
      const fills = new Set<string>(); let unsupportedFill = false;
      for (const col of [1,2]) {
        const fill = row.getCell(col).fill;
        if (fill?.type === 'pattern' && fill.pattern === 'solid') {
          if (fill.fgColor?.argb) fills.add(fill.fgColor.argb.slice(-6).toUpperCase());
          else unsupportedFill = true;
        }
      }
      const mapped = [...fills].map(mapColor);
      const conflict = new Set(mapped.map(m => `${m.reading}|${m.status}`)).size > 1;
      const status = unsupportedFill || conflict ? { reading: 'unknown' as const, status: 'unknown' as const } : mapColor([...fills][0]);
      if (status.status === 'unknown') warnings.push('Неизвестная или неоднозначная заливка: выберите статусы');
      const key = `${sheet.id}:${number}`;
      const matchKey = duplicateKey(title, authors);
      const duplicateOf = title ? seen.get(matchKey) : undefined;
      if (duplicateOf) warnings.push(`Возможный повтор строки ${duplicateOf}`);
      else if (title) seen.set(matchKey,key);
      rows.push({ key, sheet: sheet.name, row: number, title, authors, original_year: text(3), country: text(4), author_bio: text(5), themes: [...new Set([sheet.name === 'Лист2' ? '' : sheet.name, text(6)].filter(Boolean))], notes: title || author ? notes : all.join('\n'), link: href, ...status, warnings, duplicateOf });
    });
  });
  if (rows.length > 10000) throw new Error('Максимум 10 000 записей за импорт');
  return rows;
}
