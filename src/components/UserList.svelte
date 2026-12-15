<script lang="ts">
  import { onMount } from 'svelte';
  import { supabase } from '../lib/supabase.js';
  import { requireAction, type AuthContext } from '../lib/auth.js';
  import { ROLE_LABELS, type Role } from '../lib/nav.js';
  import { ROLES, friendlyUserError, isLastActiveAdmin, isOwnRow, isRole, type UserRow } from '../lib/users.js';
  import Loading from './Loading.svelte';
  import Empty from './Empty.svelte';
  import ErrorMessage from './ErrorMessage.svelte';
  import AccessDenied from './AccessDenied.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';

  let pageState = $state<'loading' | 'denied' | 'error' | 'loaded'>('loading');
  let me = $state<AuthContext | null>(null);
  let users = $state<UserRow[]>([]);

  let search = $state('');
  let roleFilter = $state<Role | ''>('');
  let searching = $state(false);

  let status = $state(''); // read out by screen readers
  let rowErrors = $state<Record<string, string>>({}); // a message beside a row whose change was refused
  let busyId = $state<string | null>(null);

  let toDeactivate = $state<UserRow | null>(null);
  let deactivateDialog = $state<ReturnType<typeof ConfirmDialog>>();

  /** Ask the database for the users that match the search box and role filter. */
  async function fetchUsers(): Promise<UserRow[]> {
    const { data, error } = await supabase
      .rpc('list_users', { p_role: roleFilter || undefined, p_search: search.trim() || undefined })
      .overrideTypes<UserRow[], { merge: false }>();
    if (error) throw error;
    return data;
  }

  async function load() {
    pageState = 'loading';
    const access = await requireAction('user.manage');
    if (!access) return; // being sent to Login
    if (!access.allowed) {
      pageState = 'denied';
      return;
    }
    me = access;

    try {
      users = await fetchUsers();
      pageState = 'loaded';
    } catch (error) {
      console.error('Could not load users:', error);
      pageState = 'error';
    }
  }

  async function applyFilters(event?: SubmitEvent) {
    event?.preventDefault();
    searching = true;
    try {
      users = await fetchUsers();
      rowErrors = {};
      status = `${users.length} ${users.length === 1 ? 'user' : 'users'} found.`;
    } catch (error) {
      console.error('Could not load users:', error);
      pageState = 'error';
    } finally {
      searching = false;
    }
  }

  function clearFilters() {
    search = '';
    roleFilter = '';
    applyFilters();
  }

  /** Put the new values into the row without reloading the list. */
  function updateRow(id: string, change: Partial<UserRow>) {
    users = users.map((u) => (u.id === id ? { ...u, ...change } : u));
  }

  function setRowError(id: string, message: string) {
    rowErrors = { ...rowErrors, [id]: message };
  }

  async function changeRole(user: UserRow, event: Event) {
    const select = event.currentTarget as HTMLSelectElement;
    const newRole = select.value;
    if (!isRole(newRole) || newRole === user.role) return;

    busyId = user.id;
    setRowError(user.id, '');
    const { error } = await supabase.rpc('set_user_role', { p_user_id: user.id, p_role: newRole });
    busyId = null;

    if (error) {
      select.value = user.role; // put the dropdown back
      setRowError(user.id, friendlyUserError(error, 'Role not changed. Try again.'));
      return;
    }
    updateRow(user.id, { role: newRole });
    status = `${user.name} is now ${ROLE_LABELS[newRole]}.`;
  }

  async function setActive(user: UserRow, isActive: boolean): Promise<string | undefined> {
    busyId = user.id;
    setRowError(user.id, '');
    const { error } = await supabase.rpc('set_user_active', { p_user_id: user.id, p_is_active: isActive });
    busyId = null;

    if (error) return friendlyUserError(error, 'Not changed. Try again.');
    updateRow(user.id, { is_active: isActive });
    status = `${user.name} is now ${isActive ? 'active' : 'inactive'}.`;
  }

  function askToDeactivate(user: UserRow) {
    toDeactivate = user;
    deactivateDialog?.show();
  }

  /** Used by the confirm dialog. Returns an error message, or nothing if it worked. */
  async function deactivate(): Promise<string | undefined> {
    if (!toDeactivate) return 'Nobody picked.';
    const problem = await setActive(toDeactivate, false);
    if (!problem) toDeactivate = null;
    return problem;
  }

  async function reactivate(user: UserRow) {
    const problem = await setActive(user, true);
    if (problem) setRowError(user.id, problem);
  }

  onMount(() => {
    load();
  });
</script>

{#if pageState === 'loading'}
  <Loading message="Loading users" />
{:else if pageState === 'denied'}
  <AccessDenied />
{:else if pageState === 'error'}
  <ErrorMessage message="Could not load users." onretry={load} />
{:else if me}
  {@const myId = me.profile.id}
  <h1>Users</h1>

  <p class="sr-only" role="status" aria-live="polite">{status}</p>

  <form class="filters" onsubmit={applyFilters} role="search">
    <div class="field">
      <label for="user-search">Search</label>
      <input id="user-search" type="search" bind:value={search} placeholder="Name or email" />
    </div>
    <div class="field">
      <label for="role-filter">Role</label>
      <select id="role-filter" bind:value={roleFilter} onchange={() => applyFilters()}>
        <option value="">All roles</option>
        {#each ROLES as role (role)}
          <option value={role}>{ROLE_LABELS[role]}</option>
        {/each}
      </select>
    </div>
    <button class="btn" type="submit" disabled={searching}>{searching ? 'Searching...' : 'Search'}</button>
  </form>

  {#if users.length === 0}
    <Empty message="No users match your search">
      <button class="btn secondary" onclick={clearFilters}>Clear filters</button>
    </Empty>
  {:else}
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Email</th>
            <th scope="col">Role</th>
            <th scope="col">Status</th>
            <th scope="col"><span class="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {#each users as user (user.id)}
            {@const own = isOwnRow(myId, user)}
            {@const lastAdmin = isLastActiveAdmin(users, user)}
            <tr>
              <td data-label="Name">
                {user.name}
                {#if own}<small>(you)</small>{/if}
              </td>
              <td data-label="Email">{user.email}</td>
              <td data-label="Role">
                <select
                  aria-label="Role for {user.name}"
                  value={user.role}
                  disabled={own || busyId === user.id}
                  onchange={(event) => changeRole(user, event)}
                >
                  {#each ROLES as role (role)}
                    <option value={role}>{ROLE_LABELS[role]}</option>
                  {/each}
                </select>
              </td>
              <td data-label="Status">{user.is_active ? 'Active' : 'Inactive'}</td>
              <td data-label="Actions">
                {#if user.is_active}
                  <button
                    class="btn secondary"
                    aria-label="Deactivate {user.name}"
                    disabled={own || lastAdmin || busyId === user.id}
                    onclick={() => askToDeactivate(user)}>Deactivate</button
                  >
                {:else}
                  <button
                    class="btn secondary"
                    aria-label="Reactivate {user.name}"
                    disabled={busyId === user.id}
                    onclick={() => reactivate(user)}>Reactivate</button
                  >
                {/if}
                {#if rowErrors[user.id]}<p class="error" role="alert">{rowErrors[user.id]}</p>{/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}

  <ConfirmDialog
    bind:this={deactivateDialog}
    title="Deactivate {toDeactivate?.name ?? 'user'}?"
    message="They will be logged out and can't log in until an Admin reactivates them. Their messages and assignments stay."
    confirmLabel="Deactivate"
    onconfirm={deactivate}
  />
{/if}

<style>
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 12px;
    margin-bottom: 16px;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .field label {
    font-size: 13px;
    font-weight: 700;
  }
  input,
  select {
    min-height: 40px;
    padding: 0 10px;
    border: 1.5px solid var(--line);
    border-radius: var(--radius-sm);
    font: inherit;
    font-size: 14px;
    font-weight: 400;
    background: #fff;
  }
  .table-wrap {
    background: #fff;
    border: 1.5px solid var(--line);
    border-radius: var(--radius-sm);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 14px;
  }
  th,
  td {
    padding: 12px;
    text-align: left;
    border-bottom: 1px solid var(--line-soft);
    vertical-align: top;
  }
  th {
    background: var(--bg);
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  small {
    display: block;
    color: var(--muted);
  }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
  td .error {
    margin-top: 6px;
  }

  /* On a phone each row becomes a card with the same controls */
  @media (max-width: 700px) {
    thead {
      position: absolute;
      left: -9999px;
    }
    table,
    tbody,
    tr,
    td {
      display: block;
    }
    tr {
      padding: 8px 0;
      border-bottom: 1.5px solid var(--line);
    }
    td {
      border: 0;
      padding: 6px 12px;
    }
    td::before {
      content: attr(data-label);
      display: block;
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      color: var(--muted);
    }
  }
</style>
