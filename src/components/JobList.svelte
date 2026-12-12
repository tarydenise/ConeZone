<script lang="ts">
  import { onMount } from 'svelte';
  import { can } from '../lib/permissions.js';
  import { requireAction } from '../lib/auth.js';
  import { supabase } from '../lib/supabase.js';
  import type { JobRecord } from '../lib/db.js';
  import { STATUS_LABELS, type JobStatus } from '../lib/jobStatus.js';
  import {
    defaultFilters,
    hasActiveFilters,
    JOBS_PER_PAGE,
    JOB_SEARCH_MAX_LENGTH,
    JOB_STATUS_OPTIONS,
    makeSearchOrFilter,
    parseJobBoardFilters,
    type JobBoardFilters,
  } from '../lib/jobBoard.js';
  import { formatDate, formatTime, isOvernight } from '../lib/time.js';
  import Loading from './Loading.svelte';
  import Empty from './Empty.svelte';
  import ErrorMessage from './ErrorMessage.svelte';
  import AccessDenied from './AccessDenied.svelte';

  type JobListItem = Pick<
    JobRecord,
    'id' | 'title' | 'client_name' | 'address' | 'date' | 'start_time' | 'end_time' | 'workers_needed' | 'status'
  > & { assignments: { count: number }[] };

  type PageState = 'loading' | 'denied' | 'error' | 'invalid' | 'loaded';

  let pageState = $state<PageState>('loading');
  let jobs = $state<JobListItem[]>([]);
  let filters = $state<JobBoardFilters>(defaultFilters());
  let searchInput = $state('');
  let totalCount = $state(0);
  let visibleJobCount = $state(0);
  let canCreateJobs = $state(false);
  let refreshing = $state(false);
  let resultsMessage = $state('');
  let filterError = $state('');
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let requestNumber = 0;
  let firstLoad = true;

  const totalPages = $derived(Math.max(1, Math.ceil(totalCount / JOBS_PER_PAGE)));
  const hasFilters = $derived(hasActiveFilters(filters));

  onMount(() => {
    void initialize();
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (debounceTimer) clearTimeout(debounceTimer);
    };
  });

  async function initialize(): Promise<void> {
    const access = await requireAction('job.view_own');
    if (!access) return;
    if (!access.allowed) {
      pageState = 'denied';
      return;
    }

    canCreateJobs = can(access.profile.role, 'job.create');
    const parsed = parseJobBoardFilters(new URLSearchParams(location.search));
    filters = parsed.filters;
    searchInput = parsed.filters.search;
    if (parsed.error) {
      filterError = parsed.error;
      pageState = 'invalid';
      return;
    }
    await loadJobs();
  }

  async function loadJobs(): Promise<void> {
    const thisRequest = ++requestNumber;
    if (firstLoad) pageState = 'loading';
    refreshing = true;
    resultsMessage = '';

    try {
      let query = supabase
        .from('jobs')
        .select(
          'id, title, client_name, address, date, start_time, end_time, workers_needed, status, assignments(count)',
          { count: 'exact' },
        )
        .order('date', { ascending: true })
        .order('start_time', { ascending: true });

      if (filters.search) query = query.or(makeSearchOrFilter(filters.search));
      if (filters.date) query = query.eq('date', filters.date);
      if (filters.status) query = query.eq('status', filters.status);
      query = query.range((filters.page - 1) * JOBS_PER_PAGE, filters.page * JOBS_PER_PAGE - 1);

      const countQuery = supabase.from('jobs').select('id', { count: 'exact', head: true });
      const [result, visibleResult] = await Promise.all([
        query.overrideTypes<JobListItem[], { merge: false }>(),
        countQuery,
      ]);

      if (result.error) throw result.error;
      if (visibleResult.error) throw visibleResult.error;
      if (result.count === null || visibleResult.count === null) {
        throw new Error('Could not calculate the visible job counts.');
      }
      if (thisRequest !== requestNumber) return;

      const count = result.count;
      const allVisibleCount = visibleResult.count;
      for (const job of result.data) getStaffedCount(job);
      const maxPage = Math.max(1, Math.ceil(count / JOBS_PER_PAGE));
      if (count > 0 && filters.page > maxPage) {
        filters = { ...filters, page: maxPage };
        updateAddress();
        await loadJobs();
        return;
      }

      jobs = result.data;
      totalCount = count;
      visibleJobCount = allVisibleCount;
      pageState = 'loaded';
      firstLoad = false;
      resultsMessage = `${count} ${count === 1 ? 'job' : 'jobs'} found. Page ${filters.page} of ${maxPage}.`;
    } catch (error) {
      console.error('Could not load jobs:', error);
      if (thisRequest === requestNumber) pageState = 'error';
    } finally {
      if (thisRequest === requestNumber) refreshing = false;
    }
  }

  function handleSearchInput(): void {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      void updateFilters({ ...filters, search: searchInput.trim(), page: 1 });
    }, 300);
  }

  function handleDateChange(event: Event): void {
    const target = event.currentTarget;
    if (!(target instanceof HTMLInputElement)) return;
    void updateFilters({ ...filters, search: searchInput.trim(), date: target.value, page: 1 });
  }

  function handleStatusChange(event: Event): void {
    const target = event.currentTarget;
    if (!(target instanceof HTMLSelectElement)) return;
    void updateFilters({
      ...filters,
      search: searchInput.trim(),
      status: target.value as JobStatus | '',
      page: 1,
    });
  }

  async function updateFilters(next: JobBoardFilters): Promise<void> {
    if (debounceTimer) clearTimeout(debounceTimer);
    filters = next;
    searchInput = next.search;
    filterError = '';
    updateAddress();
    await loadJobs();
  }

  function updateAddress(): void {
    const params = new URLSearchParams();
    if (filters.search) params.set('search', filters.search);
    if (filters.date) params.set('date', filters.date);
    if (filters.status) params.set('status', filters.status);
    if (filters.page > 1) params.set('page', String(filters.page));
    const query = params.toString();
    history.replaceState(null, '', query ? `${location.pathname}?${query}` : location.pathname);
  }

  function handlePopState(): void {
    if (debounceTimer) clearTimeout(debounceTimer);
    const parsed = parseJobBoardFilters(new URLSearchParams(location.search));
    filters = parsed.filters;
    searchInput = parsed.filters.search;
    filterError = parsed.error ?? '';
    if (parsed.error) {
      pageState = 'invalid';
      return;
    }
    void loadJobs();
  }

  function clearFilters(): void {
    void updateFilters(defaultFilters());
  }

  function changePage(page: number): void {
    if (page < 1 || page > totalPages || page === filters.page) return;
    void updateFilters({ ...filters, search: searchInput.trim(), page });
  }

  function getStaffedCount(job: JobListItem): number {
    const count = job.assignments?.[0]?.count;
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
      throw new Error(`Could not calculate staffing for job ${job.id}.`);
    }
    return count;
  }
</script>

{#if pageState === 'loading'}
  <Loading />
{:else if pageState === 'denied'}
  <AccessDenied />
{:else if pageState === 'error'}
  <ErrorMessage message="Could not load jobs." onretry={loadJobs} />
{:else}
  <div class="top">
    <h1>Jobs</h1>
    {#if canCreateJobs}<a class="btn" href="/jobs/new">+ New Job</a>{/if}
  </div>

  <section class="filters" aria-label="Search and filter jobs">
    <label class="search">
      Search jobs
      <input
        type="search"
        name="search"
        maxlength={JOB_SEARCH_MAX_LENGTH}
        placeholder="Title, client, or address"
        bind:value={searchInput}
        oninput={handleSearchInput}
      />
    </label>
    <label>
      Date
      <input type="date" name="date" value={filters.date} onchange={handleDateChange} />
    </label>
    <label>
      Status
      <select name="status" value={filters.status} onchange={handleStatusChange}>
        <option value="">All statuses</option>
        {#each JOB_STATUS_OPTIONS as status (status)}
          <option value={status}>{STATUS_LABELS[status]}</option>
        {/each}
      </select>
    </label>
    {#if hasFilters}
      <button class="clear-btn" type="button" onclick={clearFilters}>Clear filters</button>
    {/if}
  </section>

  {#if filterError}
    <p class="error" role="alert">{filterError}</p>
  {/if}

  {#if pageState === 'invalid'}
    <div class="empty">
      <p>These job filters are invalid.</p>
      <button class="btn secondary" type="button" onclick={clearFilters}>Clear filters</button>
    </div>
  {:else}
    <p class="results" role="status" aria-live="polite">{refreshing ? 'Updating results...' : resultsMessage}</p>

    {#if totalCount === 0 && visibleJobCount === 0 && !hasFilters}
      <Empty message="No jobs yet">
        {#if canCreateJobs}<a class="btn" href="/jobs/new">New Job</a>{/if}
      </Empty>
    {:else if jobs.length === 0}
      <div class="empty">
        <p>No jobs found.</p>
      </div>
    {:else}
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>Date</th><th>Time</th><th>Job</th><th>Address</th><th>Staffed</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            {#each jobs as job (job.id)}
              {@const staffed = getStaffedCount(job)}
              <tr>
                <td>{formatDate(job.date)}</td>
                <td>
                  {formatTime(job.start_time)} to {formatTime(job.end_time)}
                  {#if isOvernight(job.start_time, job.end_time)}<small>Overnight</small>{/if}
                </td>
                <td>
                  <a href={`/jobs/view?id=${encodeURIComponent(job.id)}`}>{job.title}</a>
                  {#if job.client_name}<small>{job.client_name}</small>{/if}
                </td>
                <td>{job.address}</td>
                <td>
                  {staffed} / {job.workers_needed}
                  {#if job.status === 'open' && job.workers_needed > staffed}
                    <small class="needs-more">Needs {job.workers_needed - staffed} more</small>
                  {/if}
                </td>
                <td><span class="badge {job.status}">{STATUS_LABELS[job.status]}</span></td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      {#if totalPages > 1}
        <nav class="pagination" aria-label="Job result pages">
          <button class="btn secondary" type="button" disabled={filters.page <= 1 || refreshing}
            onclick={() => changePage(filters.page - 1)}>Previous</button>
          <span>Page {filters.page} of {totalPages}</span>
          <button class="btn secondary" type="button" disabled={filters.page >= totalPages || refreshing}
            onclick={() => changePage(filters.page + 1)}>Next</button>
        </nav>
      {/if}
    {/if}
  {/if}
{/if}

<style>
  .top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  h1 { margin: 8px 0; }
  .filters { display: flex; align-items: end; gap: 12px; flex-wrap: wrap; margin: 16px 0; padding: 16px; background: #fff; border: 1.5px solid var(--line); border-radius: 6px; }
  .filters label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 700; }
  .filters input, .filters select { box-sizing: border-box; min-height: 44px; padding: 8px 10px; border: 1.5px solid var(--line); border-radius: 6px; background: #fff; color: var(--ink); font: inherit; }
  .filters .search { flex: 1 1 240px; }
  .search input { width: 100%; }
  .clear-btn { min-height: 44px; border: 0; background: transparent; color: var(--ink); text-decoration: underline; font: inherit; cursor: pointer; }
  .results { min-height: 1.5em; margin: 12px 0; color: #555; font-size: 13px; }
  .scroll { max-width: 100%; overflow-x: auto; background: #fff; border: 1.5px solid var(--line); border-radius: 6px; }
  table { width: 100%; min-width: 38rem; border-collapse: collapse; font-size: 14px; }
  th, td { padding: 12px; text-align: left; border-bottom: 1px solid #e3e3e0; vertical-align: top; }
  th { background: #f7f7f5; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; }
  small { display: block; color: #666; }
  .needs-more { margin-top: 4px; color: #7a3900; font-weight: 700; }
  .empty { display: grid; justify-items: start; gap: 12px; padding: 24px; background: #fff; border: 1.5px solid var(--line); border-radius: 6px; }
  .empty p { margin: 0; }
  .pagination { display: flex; align-items: center; justify-content: center; gap: 16px; margin: 20px 0; }
  .pagination span { font-size: 14px; }
  .error { color: #a40000; }

  @media (max-width: 600px) {
    .filters { align-items: stretch; flex-direction: column; }
    .filters label, .filters input, .filters select { width: 100%; }
    .scroll { overflow: visible; border: 0; background: transparent; }
    table, tbody { display: block; min-width: 0; }
    thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }
    tbody { display: grid; gap: 12px; }
    tr { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; padding: 14px; background: #fff; border: 1.5px solid var(--line); border-radius: 6px; }
    td { padding: 0; border: 0; }
    td:nth-child(3) { grid-column: 1 / -1; grid-row: 1; }
    td:nth-child(4) { grid-column: 1 / -1; }
    td:nth-child(5), td:nth-child(6) { align-self: center; }
  }
</style>
