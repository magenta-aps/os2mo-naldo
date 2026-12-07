<script lang="ts">
  import { _ } from "svelte-i18n"
  import { createEventDispatcher } from "svelte"
  import Icon from "@iconify/svelte"
  import closeRounded from "@iconify/icons-material-symbols/close-rounded"
  import type { FilterField } from "$lib/graphql/policyConditions.generated"
  import { validate as validateUuid } from "uuid"

  export let id: string
  // The field the values are for; never one holding a filter
  export let field: FilterField
  export let values: string[]
  export let disabled = false

  const dispatch = createEventDispatcher<{ change: string[] }>()

  let draft = ""
  // Shown once adding a value fails, not while it is typed
  let rejected = false

  const add = () => {
    const value = draft.trim()
    if (!value) return
    rejected = field.kind === "uuids" && !validateUuid(value)
    if (rejected) return
    if (!values.includes(value)) dispatch("change", [...values, value])
    draft = ""
  }
</script>

{#if field.kind === "enum"}
  <select
    {id}
    class="select select-bordered select-sm"
    value={values[0] ?? ""}
    {disabled}
    on:change={(e) => dispatch("change", [e.currentTarget.value])}
  >
    <option value="" disabled>{$_("policies.choose_value")}</option>
    {#each field.values as value (value)}
      <option {value}>{value}</option>
    {/each}
  </select>
{:else}
  <div class="flex flex-wrap items-center gap-1">
    {#each values as value (value)}
      <span class="badge badge-outline gap-1 font-mono" data-value={value}>
        {value}
        {#if !disabled}
          <button
            type="button"
            aria-label={$_("policies.remove_value", { values: { value } })}
            on:click={() =>
              dispatch(
                "change",
                values.filter((other) => other !== value)
              )}
          >
            <Icon icon={closeRounded} width="14" height="14" />
          </button>
        {/if}
      </span>
    {/each}
    {#if !disabled}
      <input
        {id}
        class="input input-bordered input-sm font-mono {rejected ? 'input-error' : ''}"
        placeholder={$_(
          field.kind === "uuids" ? "policies.paste_uuid" : "policies.type_value"
        )}
        bind:value={draft}
        on:input={() => (rejected = false)}
        on:keydown={(e) => {
          if (e.key !== "Enter") return
          e.preventDefault()
          add()
        }}
      />
      <button
        type="button"
        class="btn btn-ghost btn-xs"
        disabled={!draft.trim()}
        on:click={add}
      >
        {$_("policies.add_value")}
      </button>
    {/if}
  </div>
  {#if rejected}
    <span class="text-xs text-error">{$_("policies.invalid_uuid")}</span>
  {/if}
{/if}
