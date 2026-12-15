import { STATUS_LABELS, type JobStatus } from './jobStatus';

export const JOBS_PER_PAGE = 25;
export const JOB_SEARCH_MAX_LENGTH = 100;

export interface JobBoardFilters {
  search: string;
  date: string;
  status: JobStatus | '';
  page: number;
}

export interface ParsedJobBoardFilters {
  filters: JobBoardFilters;
  error?: string;
}

export const JOB_STATUS_OPTIONS: JobStatus[] = Object.keys(STATUS_LABELS) as JobStatus[];

export function parseJobBoardFilters(params: URLSearchParams): ParsedJobBoardFilters {
  const search = (params.get('search') ?? '').trim();
  const date = params.get('date') ?? '';
  const statusValue = params.get('status') ?? '';
  const pageValue = params.get('page') ?? '1';
  const page = Number(pageValue);

  if (search.length > JOB_SEARCH_MAX_LENGTH) {
    return { filters: defaultFilters(), error: `Search must be ${JOB_SEARCH_MAX_LENGTH} characters or fewer.` };
  }
  if (date && !isCalendarDate(date)) {
    return { filters: defaultFilters(), error: 'The date filter is invalid.' };
  }
  const status: JobStatus | '' = statusValue === '' ? '' : isJobStatus(statusValue) ? statusValue : '';
  if (statusValue && !status) {
    return { filters: defaultFilters(), error: 'The status filter is invalid.' };
  }
  if (!Number.isSafeInteger(page) || page < 1) {
    return { filters: defaultFilters(), error: 'The page number is invalid.' };
  }

  return {
    filters: {
      search,
      date,
      status,
      page,
    },
  };
}

export function defaultFilters(): JobBoardFilters {
  return { search: '', date: '', status: '', page: 1 };
}

export function hasActiveFilters(filters: JobBoardFilters): boolean {
  return Boolean(filters.search || filters.date || filters.status);
}

/** Build a PostgREST OR expression while treating search characters literally. */
export function makeSearchOrFilter(search: string): string {
  const pattern = `%${search.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')}%`;
  const quotedPattern = `"${pattern.replaceAll('"', '\\"')}"`;
  return ['title', 'client_name', 'address']
    .map((column) => `${column}.ilike.${quotedPattern}`)
    .join(',');
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isJobStatus(value: string): value is JobStatus {
  return JOB_STATUS_OPTIONS.includes(value as JobStatus);
}
