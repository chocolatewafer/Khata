import { openDb } from '../db';
import { getSettings, setSettings, type Book } from './format';

/** Opens the other ledger. Each book keeps its own "last used" account and categories. */
export function switchBook(book: Book) {
  const s = getSettings();
  if (s.book === book) return;
  openDb(book);
  setSettings({
    book,
    lastAccountId: s.shelf?.lastAccountId,
    lastCategoryByType: s.shelf?.lastCategoryByType,
    shelf: { lastAccountId: s.lastAccountId, lastCategoryByType: s.lastCategoryByType },
  });
}
