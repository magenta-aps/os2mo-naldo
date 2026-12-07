<script lang="ts">
  import { _ } from "svelte-i18n"
  import { capital } from "$lib/utils/helpers"
  import Button from "$lib/components/shared/Button.svelte"
  import { createEventDispatcher } from "svelte"
  import { inputClass } from "./controls"

  export let id: string
  export let placeholder: string
  // Whether a value may be added, and what to say when it may not
  export let accepts: (value: string) => boolean = () => true
  export let rejection = ""

  const dispatch = createEventDispatcher<{ add: string }>()

  let draft = ""
  // Shown once adding a value fails, not while it is typed
  let rejected = false

  const add = () => {
    const value = draft.trim()
    if (!value) return
    rejected = !accepts(value)
    if (rejected) return
    dispatch("add", value)
    draft = ""
  }
</script>

<!-- The rejection beside the input, not under it, which would push down
     the lines below -->
<span class="inline-flex flex-wrap items-center gap-2">
  <input
    {id}
    class="{inputClass} w-64 {rejected ? 'input-error' : ''}"
    {placeholder}
    bind:value={draft}
    on:input={() => (rejected = false)}
    on:keydown={(e) => {
      // Not the policy form's submit
      if (e.key !== "Enter") return
      e.preventDefault()
      add()
    }}
  />
  <Button
    type="button"
    outline
    title={capital($_("policies.add_value"))}
    disabled={!draft.trim()}
    on:click={add}
  />
  {#if rejected}
    <span class="text-xs text-error">{rejection}</span>
  {/if}
</span>
