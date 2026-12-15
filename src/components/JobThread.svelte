<script lang="ts">
  import { onMount } from 'svelte';
  import { supabase } from '../lib/supabase.js';
  import type { AuthContext } from '../lib/auth.js';
  import { ROLE_LABELS } from '../lib/nav.js';
  import type { JobMessageRow } from '../lib/db.js';
  import {
    MESSAGE_MAX_LENGTH,
    canDeleteMessage,
    canEditMessage,
    formatPostedAt,
    friendlyMessageError,
    pageArgs,
    splitPage,
    validateMessageBody,
    type PageCursor,
  } from '../lib/messages.js';
  import Loading from './Loading.svelte';
  import ErrorMessage from './ErrorMessage.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';

  interface Props {
    jobId: number;
    me: AuthContext;
  }

  let { jobId, me }: Props = $props();

  let threadState = $state<'loading' | 'error' | 'gone' | 'loaded'>('loading');
  let messages = $state<JobMessageRow[]>([]); // oldest first
  let hasEarlier = $state(false);
  let loadingEarlier = $state(false);
  let earlierError = $state('');

  let draft = $state('');
  let sending = $state(false);
  let sendError = $state('');
  let status = $state(''); // read out by screen readers

  let editingId = $state<number | null>(null);
  let editText = $state('');
  let saving = $state(false);
  let editError = $state('');

  let toDelete = $state<JobMessageRow | null>(null);
  let deleteDialog = $state<ReturnType<typeof ConfirmDialog>>();

  const myId = $derived(me.user.id);
  const role = $derived(me.profile.role);

  /** One page, newest first from the database. With a cursor, the page before it. */
  async function fetchPage(cursor: PageCursor | null) {
    const { data, error } = await supabase
      .rpc('list_job_messages', { p_job_id: jobId, ...pageArgs(cursor) })
      .overrideTypes<JobMessageRow[], { merge: false }>();
    if (error) throw error;
    const page = splitPage(data);
    return { items: page.items.reverse(), hasMore: page.hasMore }; // oldest first for reading
  }

  async function load() {
    threadState = 'loading';
    try {
      const page = await fetchPage(null);
      messages = page.items;
      hasEarlier = page.hasMore;
      threadState = 'loaded';
    } catch (error) {
      console.error('Could not load messages:', error);
      // Removed from the crew while the page was open: the database answers "not found"
      threadState = (error as { code?: string }).code === 'PT404' ? 'gone' : 'error';
    }
  }

  async function loadEarlier() {
    const oldest = messages[0];
    if (!oldest) return;
    loadingEarlier = true;
    earlierError = '';
    try {
      const page = await fetchPage(oldest);
      messages = [...page.items, ...messages];
      hasEarlier = page.hasMore;
    } catch (error) {
      console.error('Could not load earlier messages:', error);
      earlierError = 'Could not load earlier messages. Try again.';
    } finally {
      loadingEarlier = false;
    }
  }

  async function send(event: SubmitEvent) {
    event.preventDefault();
    if (sending) return;
    status = '';
    sendError = validateMessageBody(draft) ?? '';
    if (sendError) return;

    sending = true;
    const { data, error } = await supabase
      .from('messages')
      .insert({ job_id: jobId, body: draft.trim() })
      .select('id, body, created_at, edited_at, author_id')
      .single();
    sending = false;

    if (error) {
      sendError = friendlyMessageError(error, 'Message not sent. Try again.'); // the text stays in the box
      return;
    }

    messages = [
      ...messages,
      { ...data, author_name: me.profile.name, author_role: role, author_is_active: true },
    ];
    draft = '';
    status = 'Message sent.';
  }

  function startEdit(message: JobMessageRow) {
    editingId = message.id;
    editText = message.body;
    editError = '';
  }

  async function saveEdit(event: SubmitEvent) {
    event.preventDefault();
    if (editingId === null || saving) return;
    editError = validateMessageBody(editText) ?? '';
    if (editError) return;

    saving = true;
    const { data, error } = await supabase
      .from('messages')
      .update({ body: editText.trim() })
      .eq('id', editingId)
      .select('id, body, edited_at')
      .maybeSingle();
    saving = false;

    if (error) {
      editError = friendlyMessageError(error, 'Could not save. Try again.');
      return;
    }
    if (!data) {
      editError = 'You can no longer edit this message.';
      return;
    }
    messages = messages.map((m) => (m.id === data.id ? { ...m, body: data.body, edited_at: data.edited_at } : m));
    editingId = null;
    status = 'Message edited.';
  }

  function askToDelete(message: JobMessageRow) {
    toDelete = message;
    deleteDialog?.show();
  }

  /** Used by the confirm dialog. Returns an error message, or nothing if it worked. */
  async function deleteMessage(): Promise<string | undefined> {
    const message = toDelete;
    if (!message) return 'Nothing to delete.';
    const { data, error } = await supabase
      .from('messages')
      .delete()
      .eq('id', message.id)
      .select('id')
      .maybeSingle();

    if (error) return friendlyMessageError(error, 'Could not delete it. Try again.');
    if (!data) return 'Could not delete it. It may already be gone, or you no longer have permission.';
    messages = messages.filter((m) => m.id !== message.id);
    toDelete = null;
    status = 'Message deleted.';
  }

  onMount(() => {
    load();
  });
</script>

<section class="card thread" aria-labelledby="thread-title">
  <h2 id="thread-title">Messages</h2>
  <p class="sr-only" role="status" aria-live="polite">{status}</p>

  {#if threadState === 'loading'}
    <Loading message="Loading messages" />
  {:else if threadState === 'gone'}
    <p class="empty">You are no longer on this job's crew, so its messages are hidden.</p>
  {:else if threadState === 'error'}
    <ErrorMessage message="Could not load messages." onretry={load} />
  {:else}
    {#if hasEarlier}
      <div class="earlier">
        <button class="btn secondary" disabled={loadingEarlier} onclick={loadEarlier}>
          {loadingEarlier ? 'Loading...' : 'Load earlier messages'}
        </button>
        {#if earlierError}<p class="error" role="alert">{earlierError}</p>{/if}
      </div>
    {/if}

    {#if messages.length === 0}
      <p class="empty">No messages yet. Start the conversation.</p>
    {:else}
      <ul class="messages">
        {#each messages as message (message.id)}
          <li>
            <p class="who">
              <strong>{message.author_name}{message.author_is_active ? '' : ' (inactive)'}</strong>
              <small>{ROLE_LABELS[message.author_role] ?? message.author_role}</small>
              <time datetime={message.created_at}>{formatPostedAt(message.created_at)}</time>
              {#if message.edited_at}<small class="edited">(edited)</small>{/if}
            </p>

            {#if editingId === message.id}
              <form class="edit" onsubmit={saveEdit} novalidate>
                <label class="sr-only" for="edit-{message.id}">Edit your message</label>
                <textarea id="edit-{message.id}" bind:value={editText} rows="3"
                  aria-invalid={editError ? 'true' : undefined}></textarea>
                {#if editError}<p class="error" role="alert">{editError}</p>{/if}
                <div class="row">
                  <button class="btn" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
                  <button class="btn secondary" type="button" disabled={saving}
                    onclick={() => (editingId = null)}>Cancel</button>
                </div>
              </form>
            {:else}
              <p class="body">{message.body}</p>
              {#if canEditMessage(myId, message.author_id) || canDeleteMessage(role, myId, message.author_id)}
                <div class="row">
                  {#if canEditMessage(myId, message.author_id)}
                    <button class="link" onclick={() => startEdit(message)}
                      aria-label="Edit your message from {formatPostedAt(message.created_at)}">Edit</button>
                  {/if}
                  {#if canDeleteMessage(role, myId, message.author_id)}
                    <button class="link danger" onclick={() => askToDelete(message)}
                      aria-label="Delete message from {message.author_name}, {formatPostedAt(message.created_at)}">Delete</button>
                  {/if}
                </div>
              {/if}
            {/if}
          </li>
        {/each}
      </ul>
    {/if}

    <form class="send" onsubmit={send} novalidate>
      <label for="new-message">Message</label>
      <textarea id="new-message" bind:value={draft} rows="2" placeholder="Write a message to the crew"
        aria-describedby="message-hint" aria-invalid={sendError ? 'true' : undefined}></textarea>
      <div class="row between">
        <p id="message-hint" class="hint">{MESSAGE_MAX_LENGTH} characters maximum.</p>
        <button class="btn" type="submit" disabled={sending}>{sending ? 'Sending...' : 'Send'}</button>
      </div>
      {#if sendError}<p class="error" role="alert">{sendError}</p>{/if}
    </form>
  {/if}
</section>

<ConfirmDialog
  bind:this={deleteDialog}
  title="Delete this message?"
  message="It disappears for everyone on the job. This cannot be undone."
  confirmLabel="Delete message"
  onconfirm={deleteMessage}
/>

<style>
  .thread { max-width: 640px; margin-bottom: 16px; }
  h2 { margin: 0 0 8px; font-size: 18px; }
  .empty { color: var(--muted); }
  .earlier { display: flex; flex-direction: column; align-items: center; gap: 8px; margin: 8px 0; }
  .messages { list-style: none; margin: 0; padding: 0; }
  .messages li { padding: 12px 0; border-top: 1px solid var(--line-soft); }
  .who { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; }
  .who small, time { font-size: 13px; color: var(--muted); }
  .edited { font-style: italic; }
  .body { margin: 6px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .row { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; margin-top: 6px; }
  .between { justify-content: space-between; }
  .link {
    min-height: 44px;
    padding: 0 4px;
    border: none;
    background: none;
    color: var(--ink);
    font: inherit;
    font-size: 14px;
    text-decoration: underline;
    cursor: pointer;
  }
  .link.danger { color: var(--danger); }
  .edit { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
  .send { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; padding-top: 12px; border-top: 1.5px solid var(--line); }
  .send label { font-weight: 700; }
  textarea {
    padding: 10px 12px;
    border: 1.5px solid var(--line);
    border-radius: var(--radius-sm);
    font: inherit;
    resize: vertical;
  }
  textarea:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
  textarea[aria-invalid='true'] { border-color: var(--danger); }
  .hint { margin: 0; font-size: 13px; color: var(--muted); }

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
