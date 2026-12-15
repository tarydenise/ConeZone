<script lang="ts">
  interface Props {
    message?: string;
    /** If given, a Retry button is shown that calls it. */
    onretry?: () => void;
  }

  let { message = "Something went wrong.", onretry }: Props = $props();
</script>

<div class="state" role="alert">
  <p>{message}</p>
  {#if onretry}<button class="btn" onclick={onretry}>Retry</button>{/if}
</div>

<style>
  .state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 32px 16px;
    text-align: center;
  }
  p {
    margin: 0;
    color: var(--danger);
  }
</style>
