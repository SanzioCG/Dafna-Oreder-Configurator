import { FolderOpen } from 'lucide-react';
import { useContext, type ReactNode } from 'react';
import { Button } from '../ui/Button';
import { ErpContext } from './erp';

/**
 * Founder 2026-12-30: the one search box of "Materiallar", "Furnitura" and "Xizmatlar": the page's
 * list and 1C at once (ErpShelf), and the way to the 1C folders.
 */
export function ListSearch({
  value,
  onChange,
  browse,
  onBrowse,
  label,
  testId,
  count,
  children,
}: {
  value: string;
  onChange: (v: string) => void;
  browse: boolean;
  onBrowse: (v: boolean) => void;
  label: string;
  testId: string;
  count: string;
  /** the page's own filters */
  children?: ReactNode;
}) {
  const api = useContext(ErpContext);
  return (
    <div className="mgr-toolbar">
      <input
        type="search"
        className="mgr-list-search"
        placeholder={
          api ? "Nomi yoki artikuli: ro'yxatdan va 1C dan izlanadi" : 'Qidirish: nomi, 1C kodi'
        }
        value={value}
        onChange={(e) => {
          // a search leaves the folders
          onBrowse(false);
          onChange(e.target.value);
        }}
        aria-label={label}
        data-testid={testId}
      />
      {children}
      {api && (
        <Button
          variant="secondary"
          icon={<FolderOpen className="mgr-icon" aria-hidden />}
          aria-pressed={browse}
          onClick={() => {
            onChange('');
            onBrowse(!browse);
          }}
          data-testid="erp-browse"
        >
          {browse ? "Ro'yxatga qaytish" : '1C papkalari'}
        </Button>
      )}
      {!browse && <span className="mgr-count">{count}</span>}
    </div>
  );
}
