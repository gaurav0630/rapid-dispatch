/** One slot in the pager: a page number (1-based) or a gap. */
export type PageItem = number | 'gap';

/**
 * The page buttons to show, e.g. 1 2 3 4 5 … 10. Never more than 7 slots, so the
 * pager keeps the same width as you move through the pages. First and last are
 * always shown, and so are the pages next to the current one.
 */
export function pageItems(current: number, count: number): PageItem[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, 'gap', count];
  if (current >= count - 3) return [1, 'gap', count - 4, count - 3, count - 2, count - 1, count];
  return [1, 'gap', current - 1, current, current + 1, 'gap', count];
}
