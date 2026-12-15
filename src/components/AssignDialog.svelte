<script lang="ts">
  import { ROLE_LABELS } from '../lib/nav.js';
  import type { Person } from '../lib/db.js';
  import { canBeJobSupervisor } from '../lib/crew.js';

  interface Props {
    eligible: Person[];
    /**
     * Runs the assignment. supervisorId is one of userIds, or null to leave the job supervisor as it is.
     * Returns an error message, or null if it worked.
     */
    onassign: (userIds: string[], supervisorId: string | null) => Promise<string | null>;
  }

  let { eligible, onassign }: Props = $props();

  let dialog = $state<HTMLDialogElement>();
  let search = $state('');
  let selected = $state<string[]>([]); // ids of the ticked people
  let supervisorId = $state(''); // '' means no new job supervisor
  let saving = $state(false);
  let error = $state('');

  export function show() {
    search = '';
    selected = [];
    supervisorId = '';
    error = '';
    dialog?.showModal();
  }

  // Only ticked Supervisors can be picked as the job supervisor (FR-6)
  const supervisorChoices = $derived(
    eligible.filter((p) => selected.includes(p.id) && canBeJobSupervisor(p.role)),
  );

  // Unticking the chosen person clears the choice
  $effect(() => {
    if (supervisorId && !selected.includes(supervisorId)) supervisorId = '';
  });

  function matches(person: Person): boolean {
    return person.name.toLowerCase().includes(search.trim().toLowerCase());
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (selected.length === 0) {
      error = 'Pick at least one person.';
      return;
    }
    saving = true;
    error = '';
    try {
      const problem = await onassign([...selected], supervisorId || null);
      if (problem) error = problem; // keep it open so they can read it
      else dialog?.close();
    } finally {
      saving = false;
    }
  }
</script>

<dialog bind:this={dialog} aria-labelledby="assign-title">
  <h2 id="assign-title">Assign workers</h2>
  {#if error}<p class="error" role="alert">{error}</p>{/if}

  {#if eligible.length === 0}
    <p>No one is available to assign.</p>
  {:else}
    <label class="search">Search by name
      <input type="search" bind:value={search} />
    </label>
  {/if}

  <form onsubmit={save}>
    <div class="list">
      {#each eligible as person (person.id)}
        <!-- Hidden instead of removed, so ticks survive while searching -->
        <label class="pick" hidden={!matches(person)}>
          <input type="checkbox" value={person.id} bind:group={selected} />
          <span>{person.name} <small>{ROLE_LABELS[person.role]}</small></span>
        </label>
      {/each}
    </div>

    {#if supervisorChoices.length > 0}
      <fieldset class="supervisor">
        <legend>Job supervisor (optional)</legend>
        <label class="pick">
          <input type="radio" name="job-supervisor" value="" bind:group={supervisorId} />
          <span>Keep the current job supervisor</span>
        </label>
        {#each supervisorChoices as person (person.id)}
          <label class="pick">
            <input type="radio" name="job-supervisor" value={person.id} bind:group={supervisorId} />
            <span>{person.name}</span>
          </label>
        {/each}
      </fieldset>
    {/if}

    <div class="actions">
      <button class="btn" disabled={saving || eligible.length === 0}>{saving ? 'Saving...' : 'Save'}</button>
      <button class="btn secondary" type="button" onclick={() => dialog?.close()}>Cancel</button>
    </div>
  </form>
</dialog>

<style>
  dialog { width: calc(100% - 32px); max-width: 460px; padding: 20px; border: 1.5px solid var(--ink); border-radius: 8px; }
  dialog::backdrop { background: rgba(0, 0, 0, 0.45); }
  h2 { margin: 0 0 8px; }
  .search { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 700; margin-bottom: 12px; }
  .search input { min-height: 44px; padding: 0 12px; border: 1.5px solid var(--line); border-radius: var(--radius-sm); font: inherit; font-weight: 400; }
  .list { max-height: 280px; overflow-y: auto; border: 1.5px solid var(--line); border-radius: var(--radius-sm); }
  .list:empty { display: none; }
  .pick { display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 12px; border-bottom: 1px solid var(--line-soft); }
  .pick[hidden] { display: none; }
  .pick input { width: 22px; height: 22px; }
  small { color: var(--muted); margin-left: 4px; }
  .actions { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 16px; }
  .supervisor { margin: 16px 0 0; padding: 0 12px 4px; border: 1.5px solid var(--line); border-radius: var(--radius-sm); }
  .supervisor legend { padding: 0 4px; font-size: 13px; font-weight: 700; }
  .supervisor .pick:last-child { border-bottom: 0; }
</style>