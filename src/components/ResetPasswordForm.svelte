<script lang="ts">
  import { onMount } from 'svelte';
  import { supabase } from '../lib/supabase.js';
  import { linkState, newPasswordErrorText, validateNewPassword, type NewPasswordErrors } from '../lib/passwordReset.js';

  let pageState = $state<'loading' | 'ready' | 'expired' | 'none'>('loading');
  let password = $state('');
  let confirmation = $state('');
  let errors = $state<NewPasswordErrors>({});
  let error = $state('');
  let submitting = $state(false);

  onMount(async () => {
    // The page saves the address's hash before Supabase reads the sign-in from it and clears it.
    // Only a reset email's link opens the form: someone already logged in can't use it to skip their current password.
    const link = linkState(document.documentElement.dataset.resetLink ?? '');
    if (link !== 'recovery') {
      pageState = link;
      return;
    }
    const { data } = await supabase.auth.getSession();
    pageState = data.session ? 'ready' : 'expired';
  });

  async function handleSubmit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    error = '';
    errors = validateNewPassword(password, confirmation);
    if (errors.password || errors.confirmation) return;

    submitting = true;
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        error = newPasswordErrorText(updateError);
        submitting = false;
        return;
      }
      // Log in again with the new password, which also checks the account is still active
      await supabase.auth.signOut();
      location.href = '/login?reset=done';
    } catch {
      error = 'Could not reach the server. Try again.';
      submitting = false;
    }
  }
</script>

<main class="auth-card">
  <h1>Choose a new password</h1>

  {#if pageState === 'loading'}
    <p role="status">Checking your link...</p>
  {:else if pageState === 'ready'}
    <form onsubmit={handleSubmit} novalidate>
      {#if error}<p class="error" role="alert">{error}</p>{/if}

      <label>New password
        <input name="password" type="password" autocomplete="new-password" bind:value={password}
          aria-invalid={!!errors.password} aria-describedby="password-help" />
        <span id="password-help" class="help">At least 8 characters.</span>
        {#if errors.password}<span class="error">{errors.password}</span>{/if}
      </label>

      <label>Confirm new password
        <input name="confirmation" type="password" autocomplete="new-password" bind:value={confirmation}
          aria-invalid={!!errors.confirmation} />
        {#if errors.confirmation}<span class="error">{errors.confirmation}</span>{/if}
      </label>

      <button class="btn" disabled={submitting}>{submitting ? 'Saving...' : 'Save new password'}</button>
    </form>
  {:else}
    <p class="error" role="alert">
      {pageState === 'expired'
        ? 'This reset link has expired or was already used.'
        : 'Open this page from the link in your password reset email.'}
    </p>
    <a class="btn" href="/forgot-password">Send a new link</a>
  {/if}

  <p><a href="/login">Back to log in</a></p>
</main>

<style>
  form { display: flex; flex-direction: column; gap: 16px; }
  .help { color: var(--muted); font-size: 12px; font-weight: 400; }
  .error[role='alert'] { text-align: center; font-size: 14px; }
</style>
