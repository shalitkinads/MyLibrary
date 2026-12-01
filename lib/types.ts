export type Reading = 'unknown' | 'unread' | 'reading' | 'read';
export type EditionStatus = 'owned' | 'wanted' | 'reference';
export interface AuthorProfileSources { bio?: { text: string; sources: string[]; checked_at: string }; photo?: { file: string; source: string; credit: string; license: string; license_url: string; width: number; height: number } }
export interface Author { id: string; revision?: number; name: string; bio: string; photo: string; website?: string; is_favorite?: boolean; external_key: string; birth_date: string | null; death_date: string | null; profile_sources?: AuthorProfileSources }
export interface Edition { id: string; publisher: string; year: string; translator: string; isbn: string; cover: string; link: string; status: EditionStatus; external_key: string }
export interface Book { id: string; is_favorite?: boolean; title: string; synopsis: string; original_year: string; country: string; genres: string[]; themes: string[]; reading: Reading; series: string; series_number: string; notes: string; cover: string; is_collection: boolean; authors: Author[]; editions: Edition[]; source_refs?: unknown[]; updated_at?: string }
export interface Bibliography { id: string; title: string; year: string; external_key: string; cover: string; book_id: string | null }
export interface ImportRow { key: string; sheet: string; row: number; title: string; authors: string[]; original_year: string; country: string; author_bio: string; themes: string[]; notes: string; link: string; reading: Reading; status: EditionStatus | 'unknown'; warnings: string[]; duplicateOf?: string }
export const readingLabels: Record<Reading, string> = { unknown: 'Чтение не указано', unread: 'Не прочитана', reading: 'Читаю', read: 'Прочитана' };
export const statusLabels: Record<EditionStatus, string> = { owned: 'Есть', wanted: 'Хочу купить', reference: 'Не выбрано' };
