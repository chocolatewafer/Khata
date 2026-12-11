import { switchBook } from '../lib/book';
import { useSettings } from '../lib/format';
import { Segmented } from './Segmented';

/** One tap between your own ledger and the company's. */
export function BookSwitch({ block = false }: { block?: boolean }) {
  const { book } = useSettings();
  return (
    <Segmented value={book} options={[['personal', 'Personal'], ['company', 'Company']] as const} onChange={switchBook}
      size="sm" block={block} className="book-switch" aria-label="Ledger" />
  );
}
