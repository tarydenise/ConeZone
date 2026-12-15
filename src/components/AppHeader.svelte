<script lang="ts">
  import { onMount } from 'svelte';
  import { requireUser, logOut, type Profile } from '../lib/auth.js';
  import { navFor, homeFor, ROLE_LABELS } from '../lib/nav.js';

  let profile = $state<Profile | null>(null);
  let menuOpen = $state(false);

  const items = $derived(profile ? navFor(profile.role) : []);
  const home = $derived(profile ? homeFor(profile.role) : '/');
  const isWorker = $derived(profile?.role === 'field_worker' || profile?.role === 'supervisor');
  const initials = $derived(
    (profile?.name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')
  );

  onMount(async () => {
    const result = await requireUser(); // sends logged-out visitors to Login
    if (result) profile = result.profile;
  });

  function isCurrent(href: string): boolean {
    const path = location.pathname.replace(/\/$/, '') || '/';
    return path === href || path.startsWith(href + '/');
  }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') menuOpen = false; }} />

<header>
  <a class="brand" href={home}>
    <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
      <path d="M13 3h6l7 23H6z" fill="#f2600c" />
      <path d="M11.2 9h9.6l1.5 5H9.7zM8.8 17h14.4l1.5 5H7.3z" fill="#fff" />
      <rect x="3" y="26" width="26" height="3" rx="1.5" fill="currentColor" />
    </svg>
    ConeZone
  </a>

  {#if profile}
    <nav class="topnav" aria-label="Main">
      {#each items as item (item.href)}
        <a href={item.href} aria-current={isCurrent(item.href) ? 'page' : undefined}>{item.label}</a>
      {/each}
    </nav>

    <div class="spacer"></div>
    <div class="who">
      <span class="avatar" aria-hidden="true">{initials}</span>
      <span class="who-text">{profile.name}<small>{ROLE_LABELS[profile.role]}</small></span>
    </div>

    {#if !isWorker}
      <button class="menu-btn" aria-expanded={menuOpen} aria-controls="drawer"
        onclick={() => (menuOpen = !menuOpen)}>Menu</button>
    {/if}

    <button onclick={logOut}>Log out</button>
  {/if}
</header>

{#if profile && menuOpen && !isWorker}
  <nav id="drawer" class="drawer" aria-label="Menu">
    {#each items as item (item.href)}
      <a href={item.href} aria-current={isCurrent(item.href) ? 'page' : undefined}
        onclick={() => (menuOpen = false)}>{item.label}</a>
    {/each}
  </nav>
{/if}

{#if profile && isWorker}
  <nav class="tabbar" aria-label="Main tabs">
    {#each items as item (item.href)}
      <a href={item.href} aria-current={isCurrent(item.href) ? 'page' : undefined}>{item.label}</a>
    {/each}
  </nav>
{/if}

<style>
  header {
    position: sticky; top: 0; z-index: 20;
    display: flex; align-items: center; gap: 12px; padding: 0 16px; min-height: 60px;
    background: var(--ink); color: #fff; border-bottom: 3px solid var(--brand);
  }
  header button {
    min-height: 40px; min-width: 44px; padding: 0 14px; border: 1px solid rgba(255, 255, 255, 0.35);
    border-radius: var(--radius-sm); background: transparent; color: #fff; font: inherit; font-weight: 600; cursor: pointer;
  }
  header button:hover { background: rgba(255, 255, 255, 0.1); }
  .brand {
    display: inline-flex; align-items: center; gap: 8px; min-height: 44px;
    color: #fff; font-size: 18px; font-weight: 800; letter-spacing: -0.01em; text-decoration: none;
  }
  .brand:hover { color: #fff; }
  .spacer { flex: 1; }
  .who { display: flex; align-items: center; gap: 10px; font-size: 13px; line-height: 1.2; text-align: right; }
  .who small { display: block; opacity: 0.7; }
  .avatar {
    display: none; place-items: center; width: 34px; height: 34px; border-radius: 50%;
    background: var(--brand); color: #fff; font-size: 13px; font-weight: 800;
  }

  .topnav { display: none; gap: 4px; margin-left: 12px; }
  .topnav a {
    display: inline-flex; align-items: center; min-height: 40px; padding: 0 14px;
    color: rgba(255, 255, 255, 0.82); text-decoration: none; border-radius: var(--radius-sm); font-weight: 600;
  }
  .topnav a:hover { color: #fff; background: rgba(255, 255, 255, 0.08); }
  .topnav a[aria-current='page'] { background: rgba(255, 255, 255, 0.14); color: #fff; box-shadow: inset 0 -2px 0 var(--brand); }

  .drawer { position: sticky; top: 63px; z-index: 19; display: flex; flex-direction: column; background: var(--surface); border-bottom: 1px solid var(--line); box-shadow: var(--shadow); }
  .drawer a { display: flex; align-items: center; min-height: 48px; padding: 0 16px; color: var(--ink); text-decoration: none; border-top: 1px solid var(--line-soft); font-weight: 600; }
  .drawer a[aria-current='page'] { color: var(--brand-strong); box-shadow: inset 4px 0 0 var(--brand); }

  .tabbar {
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 10; display: flex;
    background: var(--surface); border-top: 1px solid var(--line); box-shadow: 0 -2px 10px rgba(16, 24, 40, 0.06);
    padding-bottom: env(safe-area-inset-bottom);
  }
  .tabbar a {
    flex: 1; display: flex; align-items: center; justify-content: center; min-height: 58px;
    color: var(--muted); text-decoration: none; font-size: 13px; font-weight: 600; border-top: 3px solid transparent;
  }
  .tabbar a[aria-current='page'] { color: var(--brand-strong); font-weight: 800; border-top-color: var(--brand); }

  @media (min-width: 768px) {
    header { padding: 0 24px; }
    .topnav { display: flex; }
    .menu-btn, .drawer, .tabbar { display: none; }
    .who { font-size: 14px; }
    .avatar { display: grid; }
  }
</style>
