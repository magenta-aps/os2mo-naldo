<script lang="ts">
  import { _ } from "svelte-i18n"
  import { capital } from "$lib/utils/helpers"
  import { createEventDispatcher } from "svelte"
  import { createQuery } from "$lib/http/query"
  import { fetchOptions, type Option, type Picker } from "./pickers"
  import TextValueInput from "./TextValueInput.svelte"
  import ValueChip from "./ValueChip.svelte"
  import { selectClass } from "./controls"

  export let id: string
  // A picker with a list to choose from: classes of a facet, facets, IT systems
  export let picker: Picker
  // What of the listed objects the values are
  export let property: "user_key" | "name" | "scope"
  export let values: string[]
  export let disabled = false

  const dispatch = createEventDispatcher<{ change: string[] }>()

  const options = createQuery<Option[]>([])
  $: options.run((signal) => fetchOptions(picker, signal))

  // A user key with the name it stands for, unless they are the same
  const labelOf = (option: Option, value: string) =>
    property === "user_key" && option.name !== value
      ? `${option.name} (${value})`
      : value

  // Each value once, not picked already: classes of two facets may share a
  // user key, and many classes a scope
  $: choices = ($options.data ?? [])
    .flatMap((option) => {
      const value = option[property]
      return value ? [{ value, label: labelOf(option, value) }] : []
    })
    .filter(
      (choice, index, all) =>
        !values.includes(choice.value) &&
        all.findIndex((other) => other.value === choice.value) === index
    )
    .sort((a, b) => a.label.localeCompare(b.label))

  const add = (value: string) => {
    if (!values.includes(value)) dispatch("change", [...values, value])
  }
</script>

<div class="flex flex-col gap-2">
  {#if values.length}
    <div class="flex flex-wrap items-center gap-1 min-h-8">
      {#each values as value (value)}
        <ValueChip
          {value}
          {disabled}
          on:remove={() =>
            dispatch(
              "change",
              values.filter((other) => other !== value)
            )}
        />
      {/each}
    </div>
  {/if}
  {#if !disabled}
    <div class="flex flex-wrap items-center gap-2">
      <select
        id="{id}-choice"
        class={selectClass}
        value=""
        disabled={$options.loading && !$options.data?.length}
        on:change={(e) => {
          add(e.currentTarget.value)
          e.currentTarget.value = ""
        }}
      >
        <option value="" disabled>{capital($_("policies.choose_value"))}</option>
        {#each choices as choice (choice.value)}
          <option value={choice.value}>{choice.label}</option>
        {/each}
      </select>
      <!-- Also a value no list has: one in another environment, or not made yet -->
      <TextValueInput
        {id}
        placeholder={capital($_("policies.type_value"))}
        on:add={(e) => add(e.detail)}
      />
    </div>
  {/if}
  {#if $options.error}
    <span class="text-xs text-error">{capital($_("policies.options_failed"))}</span>
  {/if}
</div>
