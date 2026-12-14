<script lang="ts">
  import { onMount } from "svelte";

  let heading = $state<HTMLHeadElement>();

  // Move focus her so screen readers announce the message right away
  onMount(() => heading?.focus());
</script>

<div class="card denied">
  <h1 bind:this={heading} tabindex="-1">Access denied</h1>
  <p>Your role does not have access to this page.</p>
  <a href="/">Go back to your home page</a>
</div>

<style>
  .denied { max-width: 480px; margin: 32px auto; }
  /* The heading gets focus from code, not from Tab, so no focus ring is needed */
  h1:focus { outline: none; }
</style>