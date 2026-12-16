<script lang="ts">
  import { untrack } from "svelte";

  interface Props {
    name: string;
    /** UTC ISO instant, or null. */
    value: string | null;
  }
  let { name, value }: Props = $props();

  const pad = (n: number) => String(n).padStart(2, "0");
  /** `datetime-local` text for an instant in the browser's zone. */
  function toLocal(iso: string | null): string {
    if (!iso) return "";
    // A value without a zone (a bare datetime-local after a failed no-JS save) is UTC, not local.
    const date = new Date(/(Z|[+-]\d\d:\d\d)$/.test(iso) ? iso : `${iso}Z`);
    if (Number.isNaN(date.getTime())) return "";
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  // Server render and no-JS: the input itself is named and labelled UTC (parsed as UTC on save).
  // After hydration: the input shows local time and a hidden field carries the UTC instant.
  let mounted = $state(false);
  let local = $state("");
  // Only the initial value seeds the field on purpose; later prop changes do not reset typing.
  const utcText = untrack(() =>
    value && !Number.isNaN(new Date(value).getTime()) ? value.slice(0, 16) : "",
  );
  let text = $state(utcText);
  const utc = $derived(local ? new Date(local).toISOString() : "");
  $effect(() => {
    local = toLocal(value);
    mounted = true;
  });
</script>

<div class="grid gap-1">
  {#if mounted}
    <label for={`${name}-input`} class="font-medium">Publish at (your local time)</label>
    <input
      id={`${name}-input`}
      type="datetime-local"
      bind:value={local}
      class="w-full rounded border border-neutral-400 p-2"
    >
    <input type="hidden" {name} value={utc}>
    <p class="text-sm text-neutral-600">Stored as UTC: {utc || "not set"}</p>
  {:else}
    <label for={`${name}-input`} class="font-medium">Publish at (UTC)</label>
    <input
      id={`${name}-input`}
      {name}
      type="datetime-local"
      bind:value={text}
      class="w-full rounded border border-neutral-400 p-2"
    >
  {/if}
</div>
