<script lang="ts">
  import { onMount } from 'svelte';
  import { supabase } from '../lib/supabase.js';
  import { requireAction, type AuthContext } from '../lib/auth.js';
  import { can } from '../lib/permissions.js';
  import { ROLE_LABELS } from '../lib/nav.js';
  import type { AnnouncementRow } from '../lib/db.js';
  import {
    MESSAGE_MAX_LENGTH,
    formatPostedAt,
    friendlyMessageError,
    pageArgs,
    splitPage,
    validateMessageBody,
    type PageCursor,
  } from '../lib/messages.js';
  import Loading from './Loading.svelte';
  import Empty from './Empty.svelte';
  import ErrorMessage from './ErrorMessage.svelte';
  import AccessDenied from './AccessDenied.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';

  let pageState = $state<'loading' | 'denied' | 'error' | 'loaded'>('loading');
  let me = $state<AuthContext | null>(null);
  let items = $state<AnnouncementRow[]>([]);
  let hasMore = $state(false);
  let loadingMore = $state(false);
  let moreError = $state('');

  let draft = $state('');
  let posting = $state(false);
  let postError = $state('');
  let status = $state(''); // read out by screen readers

  let toDelete = $state<AnnouncementRow | null>(null);
  let deleteDialog = $state<ReturnType<typeof ConfirmDialog>>();

  // Hiding the post box and Delete buttons is only for convenience.
  // The database refuses anyone else (see supabase/schema.sql).
  const canPost = $derived(me !== null && can(me.profile.role, 'announcement.post'));
  const canDelete = $derived(me !== null && can(me.profile.role, 'announcement.delete'));
  const length = $derived(draft.trim().length);

  /** Load one page. With a cursor, the page of older ones before it. */
  async function fetchPage(cursor: PageCursor | null) {
    const { data, error } = await supabase
      .rpc('list_announcements', pageArgs(cursor))
      .overrideTypes<AnnouncementRow[], { merge: false }>();
    if (error) throw error;
    return splitPage(data);
  }

  async function load() {
    pageState = 'loading';
    const access = await requireAction('announcement.view');
    if (!access) return; // being sent to Login
    if (!access.allowed) {
      pageState = 'denied';
      return;
    }
    me = access;

    try {
      const page = await fetchPage(null);
      items = page.items;
      hasMore = page.hasMore;
      pageState = 'loaded';
    } catch (error) {
      console.error('Could not load announcements:', error);
      pageState = 'error';
    }
  }

  async function loadMore() {
    const oldest = items.at(-1);
    if (!oldest) return;
    loadingMore = true;
    moreError = '';
    try {
      const page = await fetchPage(oldest);
      items = [...items, ...page.items];
      hasMore = page.hasMore;
    } catch (error) {
      console.error('Could not load older announcements:', error);
      moreError = 'Could not load more. Try again.';
    } finally {
      loadingMore = false;
    }
  }

  async function post(event: SubmitEvent) {
    event.preventDefault();
    if (!me || posting) return;
    status = '';
    postError = validateMessageBody(draft) ?? '';
    if (postError) return;

    posting = true;
    const { data, error } = await supabase
      .from('messages')
      .insert({ body: draft.trim(), is_announcement: true })
      .select('id, body, created_at, author_id')
      .single();
    posting = false;

    if (error) {
      postError = friendlyMessageError(error, 'Not posted. Try again.'); // the text stays in the box
      return;
    }

    items = [{ ...data, author_name: me.profile.name, author_role: me.profile.role }, ...items];
    draft = '';
    status = 'Announcement posted.';
  }

  function askToDelete(item: AnnouncementRow) {
    toDelete = item;
    deleteDialog?.show();
  }

  /** Used by the confirm dialog. Returns an error message, or nothing if it worked. */
  async function deleteAnnouncement(): Promise<string | undefined> {
    const item = toDelete;
    if (!item) return 'Nothing to delete.';
    const { data, error } = await supabase
      .from('messages')
      .delete()
      .eq('id', item.id)
      .select('id')
      .maybeSingle();

    if (error) return friendlyMessageError(error, 'Could not delete it. Try again.');
    items = items.filter((a) => a.id !== item.id);
    toDelete = null;
    if (!data) return; // already gone (deleted by someone else): it disappears all the same
    status = 'Announcement deleted.';
  }

  onMount(() => {
    load();
  });
</script>

{#if pageState === 'loading'}
  <Loading />
{:else if pageState === 'denied'}
  <AccessDenied />
{:else if pageState === 'error'}
  <ErrorMessage message="Could not load announcements." onretry={load} />
{:else}
  <h1>Announcements</h1>

  <p class="sr-only" role="status" aria-live="polite">{status}</p>

  {#if canPost}
    <form class="card post" onsubmit={post} novalidate>
      <label for="new-announcement">New announcement</label>
      <textarea
        id="new-announcement"
        bind:value={draft}
        rows="3"
        placeholder="Write an announcement for the whole company"
        aria-describedby="announcement-hint"
        aria-invalid={postError ? 'true' : undefined}
      ></textarea>
      <div class="post-foot">
        <p id="announcement-hint" class="hint">
          Visible to everyone. {MESSAGE_MAX_LENGTH} characters maximum.
          <span class:over={length > MESSAGE_MAX_LENGTH}>({length} / {MESSAGE_MAX_LENGTH})</span>
        </p>
        <button class="btn" type="submit" disabled={posting}>{posting ? 'Posting...' : 'Post'}</button>
      </div>
      {#if postError}<p class="error" role="alert">{postError}</p>{/if}
    </form>
  {/if}

  {#if items.length === 0}
    <Empty message="No announcements." />
  {:else}
    <ul class="list">
      {#each items as item (item.id)}
        <li class="card">
          <div class="head">
            <p class="who">
              <strong>{item.author_name} ({ROLE_LABELS[item.author_role] ?? item.author_role})</strong>
              <time datetime={item.created_at}>{formatPostedAt(item.created_at)}</time>
            </p>
            {#if canDelete}
              <button
                class="btn secondary"
                aria-label="Delete announcement from {item.author_name}, {formatPostedAt(item.created_at)}"
                onclick={() => askToDelete(item)}>Delete</button
              >
            {/if}
          </div>
          <p class="body">{item.body}</p>
        </li>
      {/each}
    </ul>

    {#if hasMore}
      <div class="more">
        <button class="btn secondary" disabled={loadingMore} onclick={loadMore}>
          {loadingMore ? 'Loading...' : 'Load more'}
        </button>
        {#if moreError}<p class="error" role="alert">{moreError}</p>{/if}
      </div>
    {/if}
  {/if}

  {#if canDelete}
    <ConfirmDialog
      bind:this={deleteDialog}
      title="Delete this announcement?"
      message="It disappears for everyone. This cannot be undone."
      confirmLabel="Delete announcement"
      onconfirm={deleteAnnouncement}
    />
  {/if}
{/if}

<style>
  h1 { margin: 8px 0 16px; }
  .post { display: flex; flex-direction: column; gap: 10px; margin-bottom: 16px; }
  .post label { font-weight: 700; }
  textarea {
    min-height: 88px;
    padding: 10px 12px;
    border: 1.5px solid var(--line);
    border-radius: var(--radius-sm);
    font: inherit;
    resize: vertical;
  }
  textarea:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
  textarea[aria-invalid='true'] { border-color: var(--danger); }
  .post-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .hint { margin: 0; font-size: 13px; color: var(--muted); }
  .over { color: var(--danger); font-weight: 700; }

  .list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
  .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
  .who { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; }
  time { font-size: 14px; color: var(--muted); }
  .body { margin: 10px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .more { display: flex; flex-direction: column; align-items: center; gap: 8px; margin-top: 16px; }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
    border: 0;
  }
</style>
