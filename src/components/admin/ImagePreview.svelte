<script lang="ts">
  interface Props {
    name: string;
    currentKey: string | null;
  }
  let { name, currentKey }: Props = $props();
  let previewUrl = $state<string | null>(null);

  function pick(event: Event) {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = file ? URL.createObjectURL(file) : null;
  }
  const shown = $derived(previewUrl ?? (currentKey ? `/media/${currentKey}` : null));
</script>

<div class="grid gap-2">
  {#if shown}
    <img
      src={shown}
      alt=""
      class="max-h-48 max-w-full rounded border border-neutral-300 object-contain"
    >
  {/if}
  <input
    id={name}
    {name}
    type="file"
    accept="image/jpeg,image/png,image/webp,image/avif"
    onchange={pick}
  >
</div>
