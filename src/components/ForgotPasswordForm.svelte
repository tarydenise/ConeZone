<script>
  import { supabase } from '../lib/supabase.js';
  import {
    normalizeEmail,
    validatePasswordReset,
    validateRecoveryEmail
  } from '../lib/validation.js';

  let step = $state('request');
  let email = $state('');
  let code = $state('');
  let password = $state('');
  let confirmPassword = $state('');
  let errors = $state({});
  let message = $state('');
  let submitting = $state(false);

  async function requestCode(event) {
    event.preventDefault();
    errors = {};
    message = '';

    const cleanEmail = normalizeEmail(email);
    const emailError = validateRecoveryEmail(cleanEmail);
    if (emailError) {
      errors = { email: emailError };
      return;
    }

    submitting = true;
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail);
    submitting = false;

    if (error) {
      errors = { form: 'Could not request a recovery code. Try again.' };
      return;
    }

    email = cleanEmail;
    step = 'verify';
    message = 'If an account exists for this email, a recovery code has been sent.';
  }

  async function verifyCode(event) {
    event.preventDefault();
    errors = {};
    message = '';

    if (!code.trim()) {
      errors = { code: 'Enter the recovery code from your email.' };
      return;
    }

    submitting = true;
    const { error } = await supabase.auth.verifyOtp({
      email,
      token: code.trim(),
      type: 'recovery'
    });
    submitting = false;

    if (error) {
      errors = { form: 'That code is invalid or expired. Request a new code and try again.' };
      return;
    }

    step = 'password';
  }

  async function updatePassword(event) {
    event.preventDefault();
    errors = validatePasswordReset({ password, confirmPassword });
    if (Object.keys(errors).length) return;

    submitting = true;
    const { error } = await supabase.auth.updateUser({ password });
    submitting = false;

    if (error) {
      errors = { form: 'Could not update your password. Try again.' };
      return;
    }

    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      console.error('Password changed, but the recovery session could not be ended:', signOutError);
      errors = { form: 'Your password was changed, but the recovery session could not be ended. Close this page before logging in.' };
      return;
    }

    step = 'done';
  }

  function useDifferentEmail() {
    step = 'request';
    code = '';
    errors = {};
    message = '';
  }
</script>

<main class="auth-card">
  <h1>Reset your password</h1>

  {#if step === 'request'}
    <p>Enter your account email and we’ll send a recovery code if an account is registered.</p>
    <form onsubmit={requestCode} novalidate>
      {#if errors.form}<p class="error" role="alert">{errors.form}</p>{/if}

      <label>Email
        <input
          name="email"
          type="email"
          autocomplete="email"
          bind:value={email}
          aria-invalid={!!errors.email}
          aria-describedby={errors.email ? 'recovery-email-error' : undefined}
        />
        {#if errors.email}<span id="recovery-email-error" class="error">{errors.email}</span>{/if}
      </label>

      <button class="btn" disabled={submitting}>
        {submitting ? 'Sending code...' : 'Send recovery code'}
      </button>
    </form>
  {:else if step === 'verify'}
    {#if message}<p role="status">{message}</p>{/if}
    <p>Enter the recovery code sent to <strong>{email}</strong>.</p>
    <form onsubmit={verifyCode} novalidate>
      {#if errors.form}<p class="error" role="alert">{errors.form}</p>{/if}

      <label>Recovery code
        <input
          name="code"
          autocomplete="one-time-code"
          inputmode="numeric"
          bind:value={code}
          aria-invalid={!!errors.code}
          aria-describedby={errors.code ? 'recovery-code-error' : undefined}
        />
        {#if errors.code}<span id="recovery-code-error" class="error">{errors.code}</span>{/if}
      </label>

      <button class="btn" disabled={submitting}>
        {submitting ? 'Checking code...' : 'Verify code'}
      </button>
    </form>
    <button class="text-button" type="button" onclick={useDifferentEmail}>Use a different email</button>
  {:else if step === 'password'}
    <p>Choose a new password for <strong>{email}</strong>.</p>
    <form onsubmit={updatePassword} novalidate>
      {#if errors.form}<p class="error" role="alert">{errors.form}</p>{/if}

      <label>New password
        <input
          name="password"
          type="password"
          autocomplete="new-password"
          bind:value={password}
          aria-invalid={!!errors.password}
          aria-describedby={errors.password ? 'new-password-error' : undefined}
        />
        {#if errors.password}<span id="new-password-error" class="error">{errors.password}</span>{/if}
      </label>

      <label>Confirm new password
        <input
          name="confirmPassword"
          type="password"
          autocomplete="new-password"
          bind:value={confirmPassword}
          aria-invalid={!!errors.confirmPassword}
          aria-describedby={errors.confirmPassword ? 'confirm-password-error' : undefined}
        />
        {#if errors.confirmPassword}<span id="confirm-password-error" class="error">{errors.confirmPassword}</span>{/if}
      </label>

      <button class="btn" disabled={submitting}>
        {submitting ? 'Updating password...' : 'Update password'}
      </button>
    </form>
  {:else}
    <p role="status">Your password has been updated. You can now log in.</p>
    <a class="btn" href="/login">Back to log in</a>
  {/if}
</main>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .text-button {
    align-self: flex-start;
    padding: 0;
    border: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
</style>
