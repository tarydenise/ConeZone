import { describe, expect, it } from 'vitest';
import {
  hasActiveFilters,
  JOBS_PER_PAGE,
  makeSearchOrFilter,
  parseJobBoardFilters,
} from './jobBoard.js';

describe('parseJobBoardFilters', () => {
  it('reads and trims shareable filter parameters', () => {
    expect(parseJobBoardFilters(new URLSearchParams(
      'search=%20main%20&date=2026-10-24&status=open&page=2',
    ))).toEqual({
      filters: { search: 'main', date: '2026-10-24', status: 'open', page: 2 },
    });
  });

  it('uses defaults when no filters are in the address', () => {
    expect(parseJobBoardFilters(new URLSearchParams()).filters).toEqual({
      search: '',
      date: '',
      status: '',
      page: 1,
    });
  });

  it.each([
    'date=2026-02-30',
    'date=10%2F24%2F2026',
    'status=unknown',
    'page=0',
    'page=1.5',
    `search=${'x'.repeat(101)}`,
  ])('rejects invalid filter parameters: %s', (query) => {
    expect(parseJobBoardFilters(new URLSearchParams(query)).error).toBeDefined();
  });

  it('treats punctuation and LIKE wildcard characters literally', () => {
    expect(makeSearchOrFilter('a,b%_c')).toBe(
      'title.ilike."%a,b\\%\\_c%",client_name.ilike."%a,b\\%\\_c%",address.ilike."%a,b\\%\\_c%"',
    );
    expect(makeSearchOrFilter('say "hi"')).toContain('\\"hi\\"');
  });

  it('detects active filters without treating the page number as one', () => {
    expect(hasActiveFilters({ search: '', date: '', status: '', page: 3 })).toBe(false);
    expect(hasActiveFilters({ search: 'Main', date: '', status: '', page: 1 })).toBe(true);
  });

  it('uses 25 jobs per page', () => {
    expect(JOBS_PER_PAGE).toBe(25);
  });
});
