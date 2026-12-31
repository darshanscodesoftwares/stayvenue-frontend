import { useLayoutEffect, useRef, type ReactNode } from 'react';

/**
 * A table that phones show as one card per row. There, each value needs its
 * column's title next to it, so the titles are copied from the header.
 */
export function DataTable({ children }: { children: ReactNode }) {
  const table = useRef<HTMLTableElement>(null);
  useLayoutEffect(() => {
    const element = table.current;
    const titles = Array.from(
      element?.tHead?.rows[0]?.cells ?? [],
      (cell) => cell.textContent ?? '',
    );
    for (const body of element?.tBodies ?? [])
      for (const row of body.rows)
        for (const cell of row.cells) {
          cell.dataset.label = titles[cell.cellIndex] ?? '';
          cell.toggleAttribute(
            'data-empty',
            ['', '—'].includes(cell.textContent?.trim() ?? '') &&
              !cell.querySelector('button, a, input'),
          );
        }
  });
  return (
    <table ref={table} className="data-table">
      {children}
    </table>
  );
}
