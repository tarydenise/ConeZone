<script lang="ts">
    import type { Snippet } from 'svelte';

  interface Props {
    message: string;
    /** Optional content under the message, such as a button. */
    children?: Snippet;
  }

  let { message, children }: Props = $props();
</script>

<div class="state">
  <p>{message}</p>
  {@render children?.()}
</div>

<style>
  .state { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 32px 16px; color: var(--muted); text-align: center; }
  p { margin: 0; }
</style>