<script lang="ts">
  import { _ } from "svelte-i18n"
  import { capital } from "$lib/utils/helpers"
  import { createEventDispatcher } from "svelte"
  import type { FilterField } from "$lib/graphql/policyConditions.generated"
  import type { Picker } from "./pickers"
  import TextValueInput from "./TextValueInput.svelte"
  import ListedValues from "./ListedValues.svelte"
  import UuidValues from "./UuidValues.svelte"
  import ValueChip from "./ValueChip.svelte"
  import { nameLabel, selectClass } from "./controls"

  export let id: string
  // Whose filter the field is in
  export let collection: string
  // The field the values are for, and its name; never one holding a filter
  export let field: FilterField
  export let name: string
  // How to pick the filter's own uuids
  export let picker: Picker
  export let values: string[]
  export let disabled = false

  const dispatch = createEventDispatcher<{ change: string[] }>()

  // The fields that are a property of the objects a picker lists, which can
  // then be chosen from that list
  const PROPERTIES = { user_keys: "user_key", name: "name", scope: "scope" } as const
  $: property =
    ["class", "facet", "itsystem"].includes(picker.kind) &&
    Object.hasOwn(PROPERTIES, name)
      ? PROPERTIES[name as keyof typeof PROPERTIES]
      : undefined
</script>

<!-- Values picked on a line of their own above the controls adding more, so
     neither moves the other -->
{#if field.kind === "enum"}
  <select
    {id}
    class={selectClass}
    value={values[0] ?? ""}
    {disabled}
    on:change={(e) => dispatch("change", [e.currentTarget.value])}
  >
    <option value="" disabled>{capital($_("policies.choose_value"))}</option>
    {#each field.values as value (value)}
      <option {value} title={value}>{nameLabel(value.toLowerCase())}</option>
    {/each}
  </select>
{:else if field.kind === "uuids"}
  <UuidValues {id} {collection} {picker} {values} {disabled} on:change />
{:else if property}
  <ListedValues {id} {picker} {property} {values} {disabled} on:change />
{:else}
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
      <TextValueInput
        {id}
        placeholder={capital($_("policies.type_value"))}
        on:add={(e) => {
          if (!values.includes(e.detail)) dispatch("change", [...values, e.detail])
        }}
      />
    {/if}
  </div>
{/if}
