<script lang="ts">
  import { onMount } from 'svelte';
  import { supabase } from '../lib/supabase.js';
  import { requireAction } from '../lib/auth.js';
  import { STATUS_LABELS } from '../lib/jobStatus.js';
  import { formatDate, formatTime, isOvernight, hasJobEnded } from '../lib/time.js';
  import { todayLocal } from '../lib/jobValidation.js';
  import type { CheckInTimes, JobRecord, MyCheckIn } from '../lib/db.js';
  import { can } from '../lib/permissions.js';
  import Loading from './Loading.svelte';
  import Empty from './Empty.svelte';
  import ErrorMessage from './ErrorMessage.svelte';
  import AccessDenied from './AccessDenied.svelte';
  import CheckIn from './CheckIn.svelte';

  // The job fields shown on a My Jobs card.
  type MyJob = Pick<JobRecord, 'id' | 'title' | 'address' | 'date' | 'start_time' | 'end_time' | 'status'> & {
    isJobSupervisor: boolean; // am I this job's supervisor?
  };
  type MyJobRow = { is_job_supervisor: boolean; jobs: Omit<MyJob, 'isJobSupervisor'> | null };

  let pageState = $state<'loading' | 'denied' | 'error' | 'loaded'>('loading');
  let today = $state<MyJob[]>([]);
  let upcoming = $state<MyJob[]>([]);
  let myId = $state('');
  let checksIn = $state(false); // Field Workers and Supervisors check in; office roles don't
  let checkIns = $state(new Map<number, CheckInTimes>());

  const NOT_CHECKED_IN: CheckInTimes = { checked_in_at: null, checked_out_at: null };

  async function loadMyJobs() {
    pageState = 'loading';

    const access = await requireAction('job.view_own');
    if (!access) return; // being sent to Login
    if (!access.allowed) {
      pageState = 'denied';
      return;
    }

    try {
      // Start from this user's own assignments, so even office roles only see their own
      const { data, error } = await supabase
        .from('assignments')
        .select('is_job_supervisor, jobs(id, title, address, date, start_time, end_time, status)')
        .eq('user_id', access.user.id)
        .overrideTypes<MyJobRow[], { merge: false }>();
      if (error) throw error;

      // My own check-in times, for the Check in buttons on today's jobs
      const { data: mine, error: checkInError } = await supabase
        .rpc('my_check_ins')
        .overrideTypes<MyCheckIn[], { merge: false }>();
      if (checkInError) throw checkInError;

      const now = new Date();
      const todayStr = todayLocal();

      const current = data
        .map((row) => (row.jobs ? { ...row.jobs, isJobSupervisor: row.is_job_supervisor } : null))
        .filter((job): job is MyJob => job !== null && !hasJobEnded(job, now)) // hide jobs that are over
        .sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));

      today = current.filter((job) => job.date <= todayStr); // includes overnight jobs still running
      upcoming = current.filter((job) => job.date > todayStr);
      myId = access.user.id;
      checksIn = can(access.profile.role, 'checkin.self');
      checkIns = new Map(mine.map((row) => [row.job_id, row]));
      pageState = 'loaded';
    } catch (error) {
      console.error('Could not load My Jobs:', error);
      pageState = 'error';
    }
  }

  onMount(() => {
    loadMyJobs();
  });
</script>

{#snippet card(job: MyJob, withCheckIn = false)}
  <li>
    <a class="job" href={`/jobs/view?id=${job.id}`}>
      <span class="when">
        {formatDate(job.date)}, {formatTime(job.start_time)} to {formatTime(job.end_time)}
        {#if isOvernight(job.start_time, job.end_time)}(Overnight){/if}
      </span>
      <strong>{job.title}</strong>
      <span>{job.address}</span>
      <span class="badge {job.status}">{STATUS_LABELS[job.status]}</span>
      {#if job.isJobSupervisor}<span class="mine">You are the job supervisor</span>{/if}
    </a>
    {#if withCheckIn && checksIn}
      <div class="check">
        <CheckIn jobId={job.id} jobTitle={job.title} status={job.status} {myId}
          times={checkIns.get(job.id) ?? NOT_CHECKED_IN} />
      </div>
    {/if}
  </li>
{/snippet}

{#if pageState === 'loading'}
  <Loading />
{:else if pageState === 'denied'}
  <AccessDenied />
{:else if pageState === 'error'}
  <ErrorMessage message="Could not load your jobs." onretry={loadMyJobs} />
{:else}
  <h1>My Jobs</h1>

  {#if today.length === 0 && upcoming.length === 0}
    <Empty message="You have no upcoming jobs. Check back after dispatch assigns you." />
  {:else}
    {#if today.length > 0}
      <h2>Today</h2>
      <ul>{#each today as job (job.id)}{@render card(job, true)}{/each}</ul>
    {/if}

    {#if upcoming.length > 0}
      <h2>Upcoming</h2>
      <ul>{#each upcoming as job (job.id)}{@render card(job)}{/each}</ul>
    {/if}
  {/if}
{/if}

<style>
  h1 { margin: 8px 0; }
  h2 { font-size: 16px; margin: 20px 0 8px; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
  li { background: #fff; border: 1.5px solid var(--line); border-radius: var(--radius-sm); }
  .check { padding: 0 16px 14px; }
  .job { display: flex; flex-direction: column; gap: 4px; min-height: 44px; padding: 14px 16px; color: var(--ink); text-decoration: none; }
  .when { font-size: 13px; color: var(--muted); }
  .badge { align-self: flex-start; margin-top: 4px; }
  .mine { font-size: 13px; font-weight: 700; }
</style>