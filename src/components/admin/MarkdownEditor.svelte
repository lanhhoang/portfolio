<script lang="ts">
  import { actions } from "astro:actions";
  import { untrack } from "svelte";

  interface Props {
    name: string;
    value: string;
    label: string;
  }
  let { name, value, label }: Props = $props();
  // Only the initial value seeds the textarea on purpose; later prop changes do not reset typing.
  let text = $state(untrack(() => value));
  let tab = $state<"write" | "preview">("write");
  let html = $state("");
  let message = $state("");
  let busy = $state(false);

  async function show(next: "write" | "preview") {
    tab = next;
    if (next !== "preview") return;
    busy = true;
    message = "";
    const body = new FormData();
    body.set("md", text);
    const { data, error } = await actions.admin.markdown.preview(body);
    busy = false;
    if (error) {
      message =
        error.code === "UNAUTHORIZED" ? "Your session ended. Sign in again." : error.message;
      html = "";
    } else {
      html = data.html;
    }
  }
</script>

<div class="grid gap-1">
  <label for={name} class="font-medium">{label}</label>
  <div class="flex gap-2">
    <button
      type="button"
      class="rounded border px-3 py-1"
      aria-pressed={tab === "write"}
      onclick={() => show("write")}
    >
      Write
    </button>
    <button
      type="button"
      class="rounded border px-3 py-1"
      aria-pressed={tab === "preview"}
      onclick={() => show("preview")}
    >
      Preview
    </button>
  </div>
  <textarea
    id={name}
    {name}
    rows="14"
    bind:value={text}
    hidden={tab === "preview"}
    class="w-full rounded border border-neutral-400 p-2 font-mono"
  ></textarea>
  {#if tab === "preview"}
    <div
      class="prose min-h-32 rounded border border-neutral-300 p-3"
      aria-live="polite"
      data-testid="md-preview"
    >
      {#if busy}
        Rendering…
      {:else if message}
        <span class="text-red-700">{message}</span>
      {:else}
        {@html html}
      {/if}
    </div>
  {/if}
</div>
