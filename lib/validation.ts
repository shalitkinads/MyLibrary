import { z } from 'zod';
import { isLifeDate, lifeDatesInOrder } from './life-dates';
export const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const authorKey = (value: string) => normalize(value).split(' ').sort().join(' ');
export const duplicateKey = (title: string, authors: string[]) => normalize(title) + '|' + [...new Set(authors.map(authorKey))].sort().join('|');
const str = z.string().max(10000).default('');
const url = z.string().max(2000).refine(v => !v || /^\/api\/files\/[a-f0-9-]+\.(jpg|png|webp|gif)$/.test(v) || /^https?:\/\//i.test(v), 'Нужна ссылка http/https или загруженное изображение').default('');
export const editionSchema = z.object({ id: z.string().uuid().optional(), publisher: str, year: str, translator: str, isbn: str, cover: url, link: url, status: z.enum(['owned','wanted','reference']), external_key: str });
export const bookSchema = z.object({ title: z.string().trim().min(1, 'Укажите название').max(1000),
  authors: z.array(z.string().trim().min(1).max(500)).max(30), synopsis: str, original_year: str, country: str,
  genres: z.array(z.string().trim().min(1).max(200)).max(50), themes: z.array(z.string().trim().min(1).max(200)).max(50),
  reading: z.enum(['unknown','unread','reading','read']), series: str, series_number: str, notes: str, cover: url,
  is_collection: z.boolean().default(false), is_favorite: z.boolean().optional(), editions: z.array(editionSchema).max(100),
  expected_updated_at: z.iso.datetime({offset:true}).optional()
});
const lifeDateSchema = z.string().refine(isLifeDate, 'Укажите год из четырёх цифр или существующую дату в формате ГГГГ-ММ-ДД').nullable().optional();
export const authorSchema = z.object({ name: z.string().trim().min(1).max(500), expected_revision: z.number().int().min(1).optional(), bio: str, photo: url, is_favorite: z.boolean().optional(), website: z.string().trim().max(2000).refine(v => { if (!v) return true; try { const u = new URL(v); return ['https:','http:'].includes(u.protocol) && !!u.hostname && !u.username && !u.password; } catch { return false; } }, 'Укажите полный адрес сайта http:// или https://').optional(),
 external_key: z.string().regex(/^$|^OL\d+A$/).default(''), birth_date: lifeDateSchema, death_date: lifeDateSchema
}).refine(a => lifeDatesInOrder(a.birth_date, a.death_date), { path: ['death_date'], message: 'Дата смерти не может быть раньше даты рождения' });
export const bibliographySchema = z.object({ title: z.string().trim().min(1).max(1000), year: str, external_key: str, cover: url });
export class ApiError extends Error { constructor(public status: number, message: string, public details?:Record<string,unknown>) { super(message); } }
