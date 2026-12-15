import { useState } from 'react';
import styles from './DataTable.module.css';

type Column<T> = {
  key: string;
  label: string;
  width?: string | number;
  minWidth?: string | number;
  render?: (row: T) => React.ReactNode;
};

export type RowsPerPageSelectorProps = {
  id: string;
  value: number;
  onChange: (value: number) => void;
  options?: number[];
};

export function RowsPerPageSelector({
  id,
  value,
  onChange,
  options = [5, 10, 20, 50],
}: RowsPerPageSelectorProps) {
  return (
    <div className={styles.paginationToolbar}>
      <label htmlFor={id}>Rows per page</label>
      <select
        id={id}
        className={styles.pageSizeSelect}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );
}

type Props<T> = {
  columns: Column<T>[];
  data: T[];
  loading?: boolean;
  pagination?: {
    pageSize: number;
    onPageSizeChange: (pageSize: number) => void;
    id?: string;
    options?: number[];
  };
  clientPagination?: {
    pageSize?: number;
    id?: string;
    options?: number[];
  };
  emptyMessage?: string;
  emptyTitle?: string;
  emptySubtitle?: string;
  emptyIcon?: React.ReactNode;
};

export default function DataTable<T extends { id: string }>({
  columns,
  data,
  loading,
  pagination,
  clientPagination,
  emptyMessage = 'No records found',
  emptyTitle,
  emptySubtitle,
  emptyIcon,
}: Props<T>) {
  const [clientPage, setClientPage] = useState(1);
  const [clientPageSize, setClientPageSize] = useState(clientPagination?.pageSize ?? 10);
  const pageSizeControl = pagination ? (
    <RowsPerPageSelector
      id={pagination.id || 'data-table-rows-per-page'}
      value={pagination.pageSize}
      onChange={pagination.onPageSizeChange}
      options={pagination.options}
    />
  ) : clientPagination ? (
    <RowsPerPageSelector
      id={clientPagination.id || 'data-table-rows-per-page'}
      value={clientPageSize}
      onChange={(pageSize) => {
        setClientPageSize(pageSize);
        setClientPage(1);
      }}
      options={clientPagination.options}
    />
  ) : null;
  const clientPageCount = clientPagination ? Math.max(1, Math.ceil(data.length / clientPageSize)) : 1;
  const safeClientPage = Math.min(clientPage, clientPageCount);
  const visibleRows = clientPagination
    ? data.slice((safeClientPage - 1) * clientPageSize, safeClientPage * clientPageSize)
    : data;

  if (loading) {
    return (
      <>
        {pageSizeControl}
        <div className={styles.loading} role="status" aria-busy="true" aria-live="polite">
          Loading records...
        </div>
      </>
    );
  }

  const title = emptyTitle || emptyMessage || 'No records are available yet';
  const subtitle = emptySubtitle || (emptyTitle ? emptyMessage : 'There are no matching items to display right now.');
  const pageNumbers =
    clientPageCount <= 7
      ? Array.from({ length: clientPageCount }, (_, index) => index + 1)
      : [
          1,
          ...Array.from(
            { length: Math.min(3, clientPageCount - 2) },
            (_, index) => Math.max(2, Math.min(clientPageCount - 3, safeClientPage - 1)) + index
          ),
          clientPageCount,
        ];

  return (
    <>
      {pageSizeControl}
      <div className={styles.wrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              {columns.map((col) => {
                const isAction =
                  col.key === 'actions' ||
                  col.key === 'operations' ||
                  col.key === 'action' ||
                  col.key === 'operation' ||
                  col.label.toLowerCase().includes('action') ||
                  col.label.toLowerCase().includes('operation');

                return (
                  <th
                    key={col.key}
                    className={isAction ? styles.actionCell : undefined}
                    style={{
                      ...(col.minWidth ? { minWidth: col.minWidth } : {}),
                      ...(col.width ? { width: col.width } : {}),
                    }}
                  >
                    {col.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className={styles.emptyCell}>
                  <div className={styles.emptyContainer}>
                    <div className={styles.emptyIconWrapper}>
                      {emptyIcon || (
                        <svg
                          className={styles.emptySvg}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
                          <circle cx="12" cy="13" r="2.5" />
                          <path d="m14 15 2.5 2.5" />
                        </svg>
                      )}
                    </div>
                    <h4 className={styles.emptyTitle}>{title}</h4>
                    <p className={styles.emptySubtitle}>{subtitle}</p>
                  </div>
                </td>
              </tr>
            ) : (
              visibleRows.map((row) => (
                <tr key={row.id}>
                  {columns.map((col) => {
                    const isAction =
                      col.key === 'actions' ||
                      col.key === 'operations' ||
                      col.key === 'action' ||
                      col.key === 'operation' ||
                      col.label.toLowerCase().includes('action') ||
                      col.label.toLowerCase().includes('operation');

                    return (
                      <td
                        key={col.key}
                        className={isAction ? styles.actionCell : undefined}
                        style={{
                          ...(col.minWidth ? { minWidth: col.minWidth } : {}),
                          ...(col.width ? { width: col.width } : {}),
                        }}
                      >
                        {col.render ? col.render(row) : (row as Record<string, unknown>)[col.key] as React.ReactNode}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {clientPagination && data.length > clientPageSize && (
        <div className={styles.clientPaginationBar}>
          <span className={styles.clientPaginationInfo}>
            Showing {(safeClientPage - 1) * clientPageSize + 1} to{' '}
            {Math.min(safeClientPage * clientPageSize, data.length)} of {data.length} records
          </span>
          <div className={styles.clientPaginationControls} aria-label="Table pagination">
            <button
              type="button"
              onClick={() => setClientPage(Math.max(1, safeClientPage - 1))}
              disabled={safeClientPage <= 1}
              aria-label="Previous page"
            >
              Previous
            </button>
            {pageNumbers.map((pageNumber, index) => (
              <span key={pageNumber} className={styles.clientPageItem}>
                {index > 0 && pageNumber - pageNumbers[index - 1] > 1 && (
                  <span className={styles.clientPageEllipsis}>…</span>
                )}
                <button
                  type="button"
                  onClick={() => setClientPage(pageNumber)}
                  aria-current={pageNumber === safeClientPage ? 'page' : undefined}
                  aria-label={`Page ${pageNumber}`}
                >
                  {pageNumber}
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={() => setClientPage(Math.min(clientPageCount, safeClientPage + 1))}
              disabled={safeClientPage >= clientPageCount}
              aria-label="Next page"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </>
  );
}