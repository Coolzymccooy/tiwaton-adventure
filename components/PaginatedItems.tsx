import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';

interface PaginatedItemsProps<T> {
  items: T[];
  pageSize: number;
  label: string;
  initialPage?: number;
  onPageChange?: (page: number) => void;
  children: (items: T[], offset: number) => React.ReactNode;
}

export function PaginatedItems<T>({ items, pageSize, label, initialPage = 0, onPageChange, children }: PaginatedItemsProps<T>) {
  const { locale } = useI18n();
  const de = locale === 'de';
  const [requestedPage, setRequestedPage] = useState(initialPage);
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(requestedPage, pageCount - 1);
  const offset = page * pageSize;

  useEffect(() => {
    if (page !== requestedPage) setRequestedPage(page);
  }, [page, requestedPage]);

  const goToPage = (nextPage: number) => {
    if (nextPage < 0 || nextPage >= pageCount) return;
    onPageChange?.(nextPage);
    setRequestedPage(nextPage);
  };

  return (
    <>
      {children(items.slice(offset, offset + pageSize), offset)}
      {pageCount > 1 && (
        <nav className="adventure-pagination" aria-label={de ? `${label} – Seiten` : `${label} pages`}>
          <span role="status">{de ? `Seite ${page + 1} von ${pageCount}` : `Page ${page + 1} of ${pageCount}`}</span>
          <div className="adventure-pagination-controls">
            <button type="button" className="adventure-icon" aria-label={de ? 'Vorherige Seite' : 'Previous page'}
              aria-disabled={page === 0} onClick={() => goToPage(page - 1)}>
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <button type="button" className="adventure-icon" aria-label={de ? 'Nächste Seite' : 'Next page'}
              aria-disabled={page === pageCount - 1} onClick={() => goToPage(page + 1)}>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
        </nav>
      )}
    </>
  );
}
