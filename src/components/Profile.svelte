<script lang="ts">
  import { onMount } from 'svelte';
  import { requireUser } from '../lib/auth.js';
  import { ROLE_LABELS } from '../lib/nav.js';
  import { supabase } from '../lib/supabase.js';
  import {
    validatePassword,
    validateProfile,
    type ProfileErrors,
    type ProfileInput,
  } from '../lib/validation.js';

  interface PasswordErrors {
    current?: string;
    newPassword?: string;
    confirmation?: string;
  }

  let userId = $state('');
  let email = $state('');
  let role = $state('');
  let name = $state('');
  let phone = $state('');
  let certifications = $state('');
  let savedProfile = $state<ProfileInput>({ name: '', phone: '', certifications: '' });
  let currentPassword = $state('');
  let newPassword = $state('');
  let confirmPassword = $state('');
  let profileErrors = $state<ProfileErrors>({});
  let passwordErrors = $state<PasswordErrors>({});
  let loading = $state(true);
  let savingProfile = $state(false);
  let changingPassword = $state(false);
  let loadError = $state('');
  let profileMessage = $state('');
  let passwordMessage = $state('');
  let showCurrentPassword = $state(false);
  let showNewPassword = $state(false);
  let showConfirmPassword = $state(false);

  const profileDirty = $derived(
    name !== savedProfile.name ||
      phone !== savedProfile.phone ||
      certifications !== savedProfile.certifications,
  );
  const passwordDirty = $derived(
    currentPassword !== '' || newPassword !== '' || confirmPassword !== '',
  );

  onMount(async () => {
    try {
      const auth = await requireUser();
      if (!auth) return;

      userId = auth.profile.id;
      email = auth.user.email ?? '';
      role = ROLE_LABELS[auth.profile.role];
      name = auth.profile.name;

      const { data, error } = await supabase
        .from('profile_details')
        .select('phone, certifications')
        .eq('user_id', auth.profile.id)
        .maybeSingle();

      if (error) {
        loadError = 'Could not load your profile. Try again.';
        return;
      }

      phone = data?.phone ?? '';
      certifications = data?.certifications ?? '';
      savedProfile = { name, phone, certifications };
    } catch {
      loadError = 'Could not reach the server. Try again.';
    } finally {
      loading = false;
    }
  });

  async function saveProfile(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    profileMessage = '';
    const values = { name, phone, certifications };
    profileErrors = validateProfile(values);
    if (Object.keys(profileErrors).length > 0) return;

    savingProfile = true;
    try {
      const { error } = await supabase.rpc('update_my_profile', {
        p_name: name.trim(),
        p_phone: phone.trim(),
        p_certifications: certifications.trim(),
      });

      if (error) {
        profileMessage = 'Could not save your profile. Check your entries and try again.';
        return;
      }

      name = name.trim();
      phone = phone.trim();
      certifications = certifications.trim();
      savedProfile = { name, phone, certifications };
      profileErrors = {};
      profileMessage = 'Profile saved.';
    } catch {
      profileMessage = 'Could not reach the server. Try again.';
    } finally {
      savingProfile = false;
    }
  }

  async function changePassword(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    passwordMessage = '';
    passwordErrors = {};

    if (!currentPassword) passwordErrors.current = 'Enter your current password.';
    const passwordError = validatePassword(newPassword);
    if (passwordError) passwordErrors.newPassword = passwordError;
    if (newPassword && confirmPassword !== newPassword) {
      passwordErrors.confirmation = 'Passwords do not match.';
    }
    if (newPassword && newPassword === currentPassword) {
      passwordErrors.newPassword = 'Choose a password different from your current one.';
    }
    if (Object.keys(passwordErrors).length > 0) return;
    if (!email || !userId) {
      passwordMessage = 'Could not verify your account. Try again.';
      return;
    }

    changingPassword = true;
    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password: currentPassword,
      });

      if (signInError || data.user.id !== userId) {
        passwordErrors = { current: 'Current password is incorrect.' };
        return;
      }

      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        passwordMessage = 'Could not change your password. Try again.';
        return;
      }

      currentPassword = '';
      newPassword = '';
      confirmPassword = '';
      passwordErrors = {};
      passwordMessage = 'Password changed.';
    } catch {
      passwordMessage = 'Could not reach the server. Try again.';
    } finally {
      changingPassword = false;
    }
  }

  function handleBeforeUnload(event: BeforeUnloadEvent): void {
    if (profileDirty || passwordDirty) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
</script>

<svelte:window onbeforeunload={handleBeforeUnload} />

<section class="profile-page" aria-labelledby="profile-title">
  <h1 id="profile-title">Profile</h1>

  {#if loading}
    <p role="status">Loading profile...</p>
  {:else if loadError}
    <p class="error" role="alert">{loadError}</p>
  {:else}
    <section class="card" aria-labelledby="details-title">
      <h2 id="details-title">Personal details</h2>
      <form onsubmit={saveProfile} novalidate>
        {#if profileMessage}<p class="message" role="status">{profileMessage}</p>{/if}

        <label>
          Name
          <input
            name="name"
            autocomplete="name"
            maxlength="100"
            bind:value={name}
            aria-invalid={!!profileErrors.name}
            aria-describedby={profileErrors.name ? 'name-error' : undefined}
            disabled={savingProfile}
          />
          {#if profileErrors.name}<span id="name-error" class="error">{profileErrors.name}</span>{/if}
        </label>

        <label>
          Email
          <input name="email" type="email" value={email} readonly />
        </label>

        <label>
          Phone
          <input
            name="phone"
            type="tel"
            autocomplete="tel"
            maxlength="20"
            placeholder="Add a phone number"
            bind:value={phone}
            aria-invalid={!!profileErrors.phone}
            aria-describedby={profileErrors.phone ? 'phone-error' : undefined}
            disabled={savingProfile}
          />
          {#if profileErrors.phone}<span id="phone-error" class="error">{profileErrors.phone}</span>{/if}
        </label>

        <label>
          Certifications
          <textarea
            name="certifications"
            maxlength="500"
            rows="4"
            placeholder="Add certifications and notes"
            bind:value={certifications}
            aria-invalid={!!profileErrors.certifications}
            aria-describedby={profileErrors.certifications ? 'certifications-error' : undefined}
            disabled={savingProfile}
          ></textarea>
          <span class="hint">{certifications.length}/500 characters</span>
          {#if profileErrors.certifications}
            <span id="certifications-error" class="error">{profileErrors.certifications}</span>
          {/if}
        </label>

        <label>
          Role
          <input name="role" value={role} readonly />
        </label>

        <button class="btn" disabled={savingProfile}>
          {savingProfile ? 'Saving...' : 'Save profile'}
        </button>
      </form>
    </section>

    <section class="card" aria-labelledby="password-title">
      <h2 id="password-title">Change password</h2>
      <form onsubmit={changePassword} novalidate>
        {#if passwordMessage}<p class="message" role="status">{passwordMessage}</p>{/if}

        <label>
          Current password
          <span class="password-field">
            <input
              name="current-password"
              type={showCurrentPassword ? 'text' : 'password'}
              autocomplete="current-password"
              bind:value={currentPassword}
              aria-invalid={!!passwordErrors.current}
              aria-describedby={passwordErrors.current ? 'current-password-error' : undefined}
              disabled={changingPassword}
            />
            <button type="button" class="toggle" onclick={() => (showCurrentPassword = !showCurrentPassword)}>
              {showCurrentPassword ? 'Hide' : 'Show'}
            </button>
          </span>
          {#if passwordErrors.current}
            <span id="current-password-error" class="error">{passwordErrors.current}</span>
          {/if}
        </label>

        <label>
          New password
          <span class="password-field">
            <input
              name="new-password"
              type={showNewPassword ? 'text' : 'password'}
              autocomplete="new-password"
              bind:value={newPassword}
              aria-invalid={!!passwordErrors.newPassword}
              aria-describedby={passwordErrors.newPassword ? 'new-password-error' : undefined}
              disabled={changingPassword}
            />
            <button type="button" class="toggle" onclick={() => (showNewPassword = !showNewPassword)}>
              {showNewPassword ? 'Hide' : 'Show'}
            </button>
          </span>
          {#if passwordErrors.newPassword}
            <span id="new-password-error" class="error">{passwordErrors.newPassword}</span>
          {/if}
        </label>

        <label>
          Confirm new password
          <span class="password-field">
            <input
              name="confirm-password"
              type={showConfirmPassword ? 'text' : 'password'}
              autocomplete="new-password"
              bind:value={confirmPassword}
              aria-invalid={!!passwordErrors.confirmation}
              aria-describedby={passwordErrors.confirmation ? 'confirm-password-error' : undefined}
              disabled={changingPassword}
            />
            <button type="button" class="toggle" onclick={() => (showConfirmPassword = !showConfirmPassword)}>
              {showConfirmPassword ? 'Hide' : 'Show'}
            </button>
          </span>
          {#if passwordErrors.confirmation}
            <span id="confirm-password-error" class="error">{passwordErrors.confirmation}</span>
          {/if}
        </label>

        <button class="btn" disabled={changingPassword}>
          {changingPassword ? 'Updating...' : 'Update password'}
        </button>
      </form>
    </section>
  {/if}
</section>

<style>
  .profile-page { display: grid; gap: 20px; max-width: 640px; margin: 0 auto; }
  h1, h2 { margin: 0; }
  h2 { margin-bottom: 16px; font-size: 1.2rem; }
  form { display: flex; flex-direction: column; gap: 16px; }
  label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 700; }
  input, textarea { box-sizing: border-box; width: 100%; min-height: 44px; padding: 10px 12px; border: 1.5px solid var(--line); border-radius: var(--radius-sm); font: inherit; font-size: 14px; font-weight: 400; }
  textarea { resize: vertical; }
  input[aria-invalid='true'], textarea[aria-invalid='true'] { border-color: var(--danger); }
  input[readonly] { background: var(--bg); }
  .password-field { display: flex; gap: 8px; }
  .password-field input { flex: 1; min-width: 0; }
  .toggle { min-width: 60px; border: 1.5px solid var(--line); border-radius: var(--radius-sm); background: #fff; font: inherit; cursor: pointer; }
  .hint { align-self: flex-end; color: var(--muted); font-size: 12px; font-weight: 400; }
  .message { margin: 0; color: var(--success); }
  .error { color: var(--danger); font-size: 13px; font-weight: 400; }
</style>
