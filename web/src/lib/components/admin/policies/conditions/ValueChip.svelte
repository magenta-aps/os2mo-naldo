<script lang="ts">
  import { _ } from "svelte-i18n"
  import { createEventDispatcher } from "svelte"
  import Icon from "@iconify/svelte"
  import closeRounded from "@iconify/icons-material-symbols/close-rounded"

  // What the chip stands for, e.g. a uuid
  export let value: string
  // What it shows, e.g. the uuid's name
  export let label = value
  // A value shown as written, not a name
  export let mono = false
  export let disabled = false

  const dispatch = createEventDispatcher<{ remove: void }>()
</script>

<span class="badge badge-outline h-7 gap-1 text-sm" data-value={value} title={value}>
  <span class={mono ? "font-mono" : ""}>{label}</span>
  {#if !disabled}
    <button
      type="button"
      aria-label={$_("policies.remove_value", { values: { value: label } })}
      on:click={() => dispatch("remove")}
    >
      <Icon icon={closeRounded} width="14" height="14" />
    </button>
  {/if}
</span>
