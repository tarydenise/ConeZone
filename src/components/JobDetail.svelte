<script lang="ts">
  import { onMount } from 'svelte';
  import { supabase } from '../lib/supabase.js';
  import { requireUser, type AuthContext } from '../lib/auth.js';
  import { can } from '../lib/permissions.js';
  import { ROLE_LABELS, type Role } from '../lib/nav.js';
  import type { AssignmentRow, CheckInTimes, CrewCheckIn, JobRecord, Person, ProfileRow } from '../lib/db.js';
  import { crewCheckInText } from '../lib/checkIn.js';
  import { sortCrew, canBeJobSupervisor } from '../lib/crew.js';
  import type { PostgrestError } from '@supabase/supabase-js';
  import {
    STATUS_LABELS,
    isFinal,
    allowedStatusChanges,
    type ManualNextStatus,
  } from '../lib/jobStatus.js';
  import { formatDate, formatTime, isOvernight } from '../lib/time.js';
  import Loading from './Loading.svelte';
  import ErrorMessage from './ErrorMessage.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import AssignDialog from './AssignDialog.svelte';
  import JobThread from './JobThread.svelte';
  import CheckIn from './CheckIn.svelte';

  type DetailJob = Pick<
    JobRecord,
    'id' | 'title' | 'client_name' | 'address' | 'date' | 'start_time' | 'end_time' | 'workers_needed' | 'notes' | 'status'
  >;

  interface CrewMember {
    id: number; // the assignment id
    userId: string;
    name: string;
    role: Role | undefined;
    isActive: boolean;
    isJobSupervisor: boolean;
    checkIn: CheckInTimes | undefined; // only loaded for people who may see it
  }

  // What the crew query returns: the assignment, plus the person's profile.
  type CrewRow = Pick<AssignmentRow, 'id' | 'user_id' | 'is_job_supervisor'> & {
    profiles: Pick<ProfileRow, 'name' | 'role' | 'is_active'> | null;
  };

  let pageState = $state<'loading' | 'notfound' | 'error' | 'loaded'>('loading');
  let job = $state<DetailJob | null>(null);
  let crew = $state<CrewMember[]>([]);
  let eligible = $state<Person[]>([]);
  // Until the profile loads, assume the least access.
  let role = $state<Role>('field_worker');
  let me = $state<AuthContext | null>(null);
  let statusError = $state('');
  let crewError = $state('');
  let seesCrewCheckIns = $state(false);
  let changing = $state(false);
  let cancelDialog = $state<ReturnType<typeof ConfirmDialog>>();
  let deleteDialog = $state<ReturnType<typeof ConfirmDialog>>();
  let assignDialog = $state<ReturnType<typeof AssignDialog>>();


  // Hiding buttons is only for convenience. The database still enforces every rule.
  const office = $derived(can(role, 'job.view_any'));
  const canEdit = $derived(job !== null && can(role, 'job.edit') && !isFinal(job.status));
  // Office roles get every allowed move. Supervisors (job.set_status_own) get the same moves
  // except Cancel. They only ever see jobs they're on, because the database hides the rest.
  const statusOptions = $derived(
    !job
      ? []
      : office
        ? allowedStatusChanges(job.status)
        : can(role, 'job.set_status_own')
          ? allowedStatusChanges(job.status).filter((s) => s !== 'cancelled')
          : [],
  );
  const canDelete = $derived(job !== null && can(role, 'job.delete'));
  const canManageCrew = $derived(job !== null && can(role, 'assignment.manage') && !isFinal(job.status));
  const backHref = $derived(office ? '/jobs' : '/my-jobs');
  // My own place on the crew, if I am on it and my role checks in
  const myCrewEntry = $derived(
    me && can(role, 'checkin.self') ? crew.find((c) => c.userId === me?.user.id) : undefined
  );
  const checkedInCount = $derived(crew.filter((c) => c.checkIn?.checked_in_at).length);

  const STATUS_BUTTONS: Partial<Record<ManualNextStatus, string>> = {
    in_progress: 'Start job (In Progress)',
    completed: 'Mark Completed'
  };

  // quiet: refresh in place without showing Loading (used after a change)
  async function loadJob({ quiet = false } = {}) {
    if (!quiet) pageState = 'loading';

    const user = await requireUser();
    if (!user) return; // being sent to Login
    me = user;
    role = user.profile.role;

    const id = new URLSearchParams(location.search).get('id');
    if (!id || !/^\d+$/.test(id)) {
      pageState = 'notfound';
      return;
    }

    try {
      const { data, error } = await supabase
        .from('jobs')
        .select('id, title, client_name, address, date, start_time, end_time, workers_needed, notes, status')
        .eq('id', Number(id))
        .maybeSingle<DetailJob>();

      if (error) throw error;

      // Missing, or hidden by Row Level Security (not on this crew): both look the same
      if (!data) {
        pageState = 'notfound';
        return;
      }

      // The crew, with each person's name and role from profiles
      const { data: rows, error: crewLoadError } = await supabase
        .from('assignments')
        .select('id, user_id, is_job_supervisor, profiles(name, role, is_active)')
        .eq('job_id', data.id)
        .overrideTypes<CrewRow[], { merge: false }>();
      if (crewLoadError) throw crewLoadError;

      // Check-in times. The office and Supervisors see everyone's; a Field Worker gets only their own.
      const { data: checkInRows, error: checkInError } = await supabase
        .rpc('job_check_ins', { p_job_id: data.id })
        .overrideTypes<CrewCheckIn[], { merge: false }>();
      if (checkInError) throw checkInError;
      const checkIns = new Map(checkInRows.map((c) => [c.user_id, c]));

      // The job supervisor first, then by name
      const crewList = sortCrew(
        rows.map((r): CrewMember => ({
          id: r.id,
          userId: r.user_id,
          name: r.profiles?.name ?? 'Unknown',
          role: r.profiles?.role,
          isActive: r.profiles?.is_active ?? true,
          isJobSupervisor: r.is_job_supervisor,
          checkIn: checkIns.get(r.user_id)
        }))
      );

      // People who could still be added (office roles only, and not on final jobs)
      let people: Person[] = [];
      if (can(role, 'assignment.manage') && !isFinal(data.status)) {
        const { data: profiles, error: peopleError } = await supabase
          .from('profiles')
          .select('id, name, role')
          .eq('is_active', true)
          .in('role', ['field_worker', 'supervisor'])
          .order('name')
          .overrideTypes<Person[], { merge: false }>();
        if (peopleError) throw peopleError;
        const onJob = new Set(crewList.map((c) => c.userId));
        people = profiles.filter((p) => !onJob.has(p.id));
      }

      job = data;
      crew = crewList;
      seesCrewCheckIns = can(role, 'checkin.view_crew'); // Supervisors only reach this page for their own jobs
      eligible = people;
      pageState = 'loaded';
    } catch (error) {
      console.error('Could not load job:', error);
      pageState = 'error';
    }
  }

  /** Ask the database to change the status. Returns an error message, or null if it worked. */
  async function changeStatus(status:ManualNextStatus): Promise<string | null> {
    if (!job) return 'This job is not loaded yet.';
    statusError = '';
    changing = true;
    const { error } = await supabase.rpc('set_job_status', { p_job_id: job.id, p_status: status });
    changing = false;

    if (error) {
      console.error('Status update failed:', error);
      statusError =
        error.code === 'PT403' ? 'You do not have permission to change this job.'
        : error.code === 'PT409' ? 'That status change is not allowed.'
        : 'Could not update the job. Try again.';
      return statusError;
    }

    await loadJob({ quiet: true }); // show what the database actually stored
    return null;
  }

  /** Delete the job. Returns an error message, or nothing if it worked (then goes to the list). */
  async function deleteJob(): Promise<string | undefined> {
    if (!job) return 'This job is not loaded yet.';
    const { data, error } = await supabase
      .from('jobs')
      .delete()
      .eq('id', job.id)
      .select('id')
      .maybeSingle();

    if (error) {
      console.error('Job delete failed:', error);
      return 'Could not delete the job. Try again.';
    }
    if (!data) return 'The job was not found or you no longer have permission to delete it.';

    location.assign('/jobs');
  }

  /** Turn a crew error from the database into a message. */
  function crewMessage(error: PostgrestError): string {
    console.error('Crew change failed:', error);
    if (error.code === 'PT403') return 'You do not have permission to change this crew.';
    if (error.code === 'PT400' || error.code === 'PT409') return `${error.message}.`; // the database's own wording
    return 'Could not update the crew. Try again.';
  }

  /** Used by the Assign dialog. Returns an error message, or null if it worked. */
  async function assignWorkers(userIds: string[], supervisorId: string | null): Promise<string | null> {
    if (!job) return 'This job is not loaded yet.';
    const { error } = await supabase.rpc('assign_workers', {
      p_job_id: job.id,
      p_user_ids: userIds,
      ...(supervisorId ? { p_supervisor_id: supervisorId } : {})
    });
    if (error) return crewMessage(error);
    await loadJob({ quiet: true }); // new count, and maybe Open -> Staffed
    return null;
  }

  async function removeWorker(assignmentId: number): Promise<void> {
    crewError = '';
    changing = true;
    const { error } = await supabase.rpc('remove_assignment', { p_assignment_id: assignmentId });
    changing = false;
    if (error) {
      crewError = crewMessage(error);
      return;
    }
    await loadJob({ quiet: true }); // new count, and maybe Staffed -> Open
  }

  /** Make a crew member the job supervisor (the old one is cleared), or clear it. */
  async function setJobSupervisor(member: CrewMember, isJobSupervisor: boolean): Promise<void> {
    crewError = '';
    changing = true;
    const { error } = await supabase.rpc('set_job_supervisor', {
      p_assignment_id: member.id,
      p_is_job_supervisor: isJobSupervisor
    });
    changing = false;
    if (error) {
      crewError = crewMessage(error);
      return;
    }
    await loadJob({ quiet: true });
  }

  onMount(() => {
    loadJob();
  });
</script>

{#if pageState === 'loading'}
  <Loading />
{:else if pageState === 'notfound'}
  <div class="card narrow">
    <h1>Not found</h1>
    <p>We could not find that job.</p>
    <a href={backHref}>Back to jobs</a>
  </div>
{:else if pageState === 'error'}
  <ErrorMessage message="Could not load this job." onretry={() => loadJob()} />
{:else if job}
  <p><a href={backHref}>&larr; {office ? 'All jobs' : 'My jobs'}</a></p>

  <div class="top">
    <h1>{job.title}</h1>
    <span class="badge {job.status}">{STATUS_LABELS[job.status]}</span>
  </div>

  {#if isFinal(job.status)}
    <p class="note">This job is {STATUS_LABELS[job.status].toLowerCase()} and can no longer be edited.</p>
  {/if}

  <section class="card">
    <dl>
      {#if job.client_name}
        <dt>Client</dt><dd>{job.client_name}</dd>
      {/if}
      <dt>Address</dt><dd>{job.address}</dd>
      <dt>Date</dt><dd>{formatDate(job.date)}</dd>
      <dt>Time</dt>
      <dd>
        {formatTime(job.start_time)} to {formatTime(job.end_time)}
        {#if isOvernight(job.start_time, job.end_time)}(Overnight, ends the next day){/if}
      </dd>
      <dt>Workers needed</dt><dd>{job.workers_needed}</dd>
      {#if job.notes}
        <dt>Notes</dt><dd class="notes">{job.notes}</dd>
      {/if}
    </dl>

    {#if canEdit || statusOptions.length || canDelete}
      <div class="actions">
        {#if canEdit}
          <a class="btn" href={`/jobs/edit?id=${job.id}`}>Edit</a>
        {/if}

        {#each statusOptions.filter((s) => s !== 'cancelled') as option (option)}
          <button class="btn" disabled={changing} onclick={() => changeStatus(option)}>
            {STATUS_BUTTONS[option]}
          </button>
        {/each}

        {#if statusOptions.includes('cancelled')}
          <button class="btn secondary" disabled={changing} onclick={() => cancelDialog?.show()}>Cancel job</button>
        {/if}

        {#if canDelete}
          <button class="btn danger" disabled={changing} onclick={() => deleteDialog?.show()}>Delete</button>
        {/if}
      </div>
    {/if}

    {#if statusError}<p class="error" role="alert">{statusError}</p>{/if}
  </section>

  {#if myCrewEntry && me}
    <section class="card" aria-labelledby="checkin-title">
      <h2 id="checkin-title" class="section-title">Check in</h2>
      {#key job.id}
        <CheckIn jobId={job.id} jobTitle={job.title} status={job.status} myId={me.user.id}
          times={myCrewEntry.checkIn ?? { checked_in_at: null, checked_out_at: null }} />
      {/key}
    </section>
  {/if}

  <section class="card crew">
    <div class="crew-head">
      <h2>Crew ({crew.length} of {job.workers_needed})</h2>
      {#if canManageCrew}
        <button class="btn" onclick={() => assignDialog?.show()}>+ Assign</button>
      {/if}
    </div>

    {#if seesCrewCheckIns && crew.length > 0}
      <p class="count">{checkedInCount} of {crew.length} checked in</p>
    {/if}

    {#if crewError}<p class="error" role="alert">{crewError}</p>{/if}

    {#if crew.length === 0}
      <p class="empty">No one assigned yet</p>
    {:else}
      <ul>
        {#each crew as member (member.id)}
          <li>
            <span>
              {member.name}{member.isActive ? '' : ' (inactive)'}
              {#if member.isJobSupervisor}<span class="badge job-sup">Job supervisor</span>{/if}
              <small>{member.role ? ROLE_LABELS[member.role] : ''}</small>
            </span>
            {#if seesCrewCheckIns}
              <span class="check-status" class:in={member.checkIn?.checked_in_at}>{crewCheckInText(member.checkIn)}</span>
            {/if}
            {#if canManageCrew}
              <span class="crew-actions">
                {#if member.isJobSupervisor}
                  <button class="btn secondary" disabled={changing} aria-label="Clear {member.name} as job supervisor"
                    onclick={() => setJobSupervisor(member, false)}>Clear supervisor</button>
                {:else if canBeJobSupervisor(member.role) && member.isActive}
                  <button class="btn secondary" disabled={changing} aria-label="Make {member.name} job supervisor"
                    onclick={() => setJobSupervisor(member, true)}>Make supervisor</button>
                {/if}
                <button class="btn secondary" disabled={changing} aria-label="Remove {member.name}"
                  onclick={() => removeWorker(member.id)}>Remove</button>
              </span>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  {#if me}
    <!-- Keyed by job, so the thread reloads only if a different job is opened -->
    {#key job.id}
      <JobThread jobId={job.id} {me} />
    {/key}
  {/if}

  <ConfirmDialog
    bind:this={cancelDialog}
    title="Cancel this job?"
    message="The job stays on record marked Cancelled, but it can't be reopened."
    confirmLabel="Cancel job"
    onconfirm={() => changeStatus('cancelled')}
  />

  <ConfirmDialog
    bind:this={deleteDialog}
    title="Delete this job?"
    message="This permanently removes the job and its crew. This cannot be undone."
    confirmLabel="Delete job"
    onconfirm={deleteJob}
  />

  {#if canManageCrew}
    <AssignDialog bind:this={assignDialog} {eligible} onassign={assignWorkers} />
  {/if}
{/if}

<style>
  .top { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  h1 { margin: 8px 0; }
  .card { max-width: 640px; margin-bottom: 16px; }
  .narrow { max-width: 480px; margin: 32px auto; }
  dl { margin: 0; display: grid; grid-template-columns: 1fr; gap: 4px 16px; }
  dt { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); margin-top: 12px; }
  dd { margin: 0; }
  .notes { white-space: pre-wrap; overflow-wrap: anywhere; }
  .note { padding: 10px 12px; background: #fff1c2; border: 1.5px solid var(--ink); border-radius: var(--radius-sm); max-width: 640px; }
  .actions { margin-top: 20px; display: flex; gap: 12px; flex-wrap: wrap; }
  .error { margin-top: 12px; }

  .crew-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .crew h2 { margin: 0; font-size: 18px; }
  .crew ul { list-style: none; margin: 12px 0 0; padding: 0; }
  .crew li { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 52px; border-top: 1px solid var(--line-soft); }
  .crew small { display: block; color: var(--muted); }
  .empty { color: var(--muted); }
  .section-title { margin: 0 0 12px; font-size: 18px; }
  .count { margin: 8px 0 0; color: var(--muted); }
  .check-status { margin-left: auto; font-size: 14px; color: var(--muted); text-align: right; }
  .check-status.in { color: var(--ink); font-weight: 700; }
  .job-sup { margin-left: 6px; font-size: 12px; vertical-align: middle; }
  .crew li:has(.crew-actions) { flex-wrap: wrap; padding: 8px 0; }
  .crew-actions { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
  /* On a phone the buttons get their own row under the name */
  @media (max-width: 599px) {
    .crew-actions { flex-basis: 100%; justify-content: flex-start; }
  }

  @media (min-width: 600px) {
    dl { grid-template-columns: 160px 1fr; }
    dt { margin-top: 0; }
  }
</style>