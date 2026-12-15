<script lang="ts">
  import { supabase } from '../lib/supabase.js';
  import { normalizeEmail } from '../lib/validation.js';
  import { resetRequestErrorText } from '../lib/passwordReset.js';

  let email = $state('');
  let error = $state('');
  let sentTo = $state('');
  let submitting = $state(false);

  async function handleSubmit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    error = '';
    const cleanEmail = normalizeEmail(email);
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      error = 'Enter a valid email address.';
      return;
    }

    submitting = true;
    try {
      const { error: sendError } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${location.origin}/reset-password`
      });
      // Supabase answers the same whether or not the account exists, so this page does too
      if (sendError) error = resetRequestErrorText(sendError);
      else sentTo = cleanEmail;
    } catch {
      error = 'Could not reach the server. Try again.';
    } finally {
      submitting = false;
    }
  }
</script>

<main class="auth-card">
  <h1>Reset your password</h1>

  {#if sentTo}
    <p class="notice" role="status">Check your email</p>
    <p>If an account uses <strong>{sentTo}</strong>, we sent it a link to choose a new password. The link works once and expires in 1 hour.</p>
    <p>No email? Check your spam folder, or <button class="link" onclick={() => (sentTo = '')}>try again</button>.</p>
  {:else}
    <p>Enter your account's email and we'll send you a link to choose a new password.</p>

    <form onsubmit={handleSubmit} novalidate>
      {#if error}<p class="error" role="alert">{error}</p>{/if}

      <label>Email
        <input name="email" type="email" autocomplete="email" bind:value={email} aria-invalid={!!error} />
      </label>

      <button class="btn" disabled={submitting}>{submitting ? 'Sending...' : 'Send reset link'}</button>
    </form>
  {/if}

  <p><a href="/login">Back to log in</a></p>
</main>

<style>
  form { display: flex; flex-direction: column; gap: 16px; }
  .link {
    padding: 0; border: 0; background: none; color: var(--brand-strong);
    font: inherit; text-decoration: underline; text-underline-offset: 2px; cursor: pointer;
  }
</style>
