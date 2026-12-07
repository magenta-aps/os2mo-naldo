<script lang="ts">
  // Stands in for Search, whose dropdown jsdom cannot drive: a button picks
  // `searchPick`, as a choice in the dropdown would, through the same binding
  // and event the real one has
  import { createEventDispatcher } from "svelte"
  import { searchPick } from "./searchPick"

  export let id: string
  export let type: string
  export let value: { uuid: string; name: string } | undefined = undefined
  // Passed to Search, shown on the button, so a test can tell
  export let title = ""
  export let at: unknown = undefined
  export let extra_classes = ""
  export let bare = false

  const dispatch = createEventDispatcher<{ change: { uuid: string; name: string } }>()
</script>

<button
  type="button"
  {id}
  {title}
  class={extra_classes}
  data-search={type}
  data-bare={bare || undefined}
  data-at={at ? String(at) : undefined}
  on:click={() => {
    value = { ...searchPick }
    dispatch("change", { ...searchPick })
  }}
>
  {value?.name ?? ""}
</button>
