<script lang="ts">
  import { supabase } from '../lib/supabase.js';
  import type { JobStatus } from '../lib/jobStatus.js';
  import type { CheckInTimes, CrewCheckIn } from '../lib/db.js';
  import { checkInAllowedFor, checkInErrorText, myCheckInText } from '../lib/checkIn.js';
  import ConfirmDialog from './ConfirmDialog.svelte';

  interface Props {
    jobId: number;
    jobTitle: string;
    status: JobStatus;
    myId: string;
    /** What the page already loaded. The button keeps its own copy after that. */
    times: CheckInTimes;
  }

  let { jobId, jobTitle, status, myId, times }: Props = $props();

  // Only the starting value is wanted here; after that this keeps its own copy.
  // svelte-ignore state_referenced_locally
  let mine = $state<CheckInTimes>({ ...times });
  let busy = $state<'' | 'in' | 'out'>('');
  let error = $state('');
  let announcement = $state('');
  let checkOutDialog = $state<ReturnType<typeof ConfirmDialog>>();

  const shown = $derived(myCheckInText(mine));
  const canCheckIn = $derived(!mine.checked_in_at && checkInAllowedFor(status));
  const canCheckOut = $derived(!!mine.checked_in_at && !mine.checked_out_at);

  /** Ask the database what it has, after a refusal that may mean the page was out of date. */
  async function refresh(): Promise<void> {
    const { data } = await supabase
      .rpc('job_check_ins', { p_job_id: jobId })
      .overrideTypes<CrewCheckIn[], { merge: false }>();
    const row = data?.find((r) => r.user_id === myId);
    if (row) mine = { checked_in_at: row.checked_in_at, checked_out_at: row.checked_out_at };
  }

  async function checkIn(): Promise<void> {
    if (busy) return; // a second tap while the first is on its way
    busy = 'in';
    error = '';
    const { data, error: failed } = await supabase.rpc('check_in', { p_job_id: jobId });
    busy = '';
    if (failed) {
      error = checkInErrorText(failed);
      if (failed.code === 'PT409') await refresh(); // already checked in: show the time it has
      return;
    }
    mine = { ...mine, checked_in_at: data };
    announcement = myCheckInText(mine) ?? '';
  }

  /** Used by the Check out dialog. Returns an error message, or nothing if it worked. */
  async function checkOut(): Promise<string | undefined> {
    busy = 'out';
    error = '';
    const { data, error: failed } = await supabase.rpc('check_out', { p_job_id: jobId });
    busy = '';
    if (failed) {
      const message = checkInErrorText(failed);
      if (failed.code === 'PT409') await refresh();
      return message;
    }
    mine = { ...mine, checked_out_at: data };
    announcement = myCheckInText(mine) ?? '';
  }
</script>

<div class="check-in">
  {#if shown}<p class="state">{shown}</p>{/if}

  {#if canCheckIn}
    <button class="btn big" disabled={busy !== ''} onclick={checkIn} aria-label="Check in to {jobTitle}">
      {busy === 'in' ? 'Checking in...' : 'Check in'}
    </button>
  {:else if canCheckOut}
    <button class="btn big secondary" disabled={busy !== ''} onclick={() => checkOutDialog?.show()}
      aria-label="Check out of {jobTitle}">
      {busy === 'out' ? 'Checking out...' : 'Check out'}
    </button>
  {/if}

  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <p class="sr-only" role="status" aria-live="polite">{announcement}</p>
</div>

<ConfirmDialog
  bind:this={checkOutDialog}
  title="Check out now?"
  message="Your check-out time is recorded now and can't be changed."
  confirmLabel="Check out"
  onconfirm={checkOut}
/>

<style>
  .check-in { display: flex; flex-direction: column; gap: 8px; }
  .state { margin: 0; font-weight: 700; }
  .big { min-height: 52px; width: 100%; font-size: 17px; }
  .error { margin: 0; }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
  @media (min-width: 600px) {
    .big { width: auto; align-self: flex-start; min-width: 200px; }
  }
</style>
