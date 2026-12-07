<script lang="ts">
  import { _ } from "svelte-i18n"
  import Button from "$lib/components/shared/Button.svelte"
  import { capital } from "$lib/utils/helpers"
  import { createEventDispatcher } from "svelte"
  import Icon from "@iconify/svelte"
  import deleteOutlineRounded from "@iconify/icons-material-symbols/delete-outline-rounded"
  import { filters } from "$lib/graphql/policyConditions.generated"
  import type { Requirement } from "$lib/utils/policyConditions"
  import ValuesInput from "./ValuesInput.svelte"
  import { pickerFor } from "./pickers"
  import { iconButtonClass, nameLabel, selectClass, wordClass } from "./controls"

  export let id: string
  // Whose filter the requirements are on
  export let collection: string
  export let requirements: Requirement[]
  // Fields of the filter set elsewhere, like a sent value's own `uuids`
  export let excluded: string[] = []
  // The field holding this filter, if it is nested: which facet's classes a
  // class's uuids are picked from
  export let via: string | undefined = undefined
  export let disabled = false

  const dispatch = createEventDispatcher<{ change: Requirement[] }>()

  $: fields = filters[collection] ?? {}
  $: names = Object.keys(fields)
    .filter((name) => !excluded.includes(name))
    .sort()
  // A required field first, as every filter needs it
  $: offered = [
    ...names.filter((name) => fields[name].required),
    ...names.filter((name) => !fields[name].required),
  ]
  $: used = requirements.map((requirement) => requirement.field)
  // A filter takes each field once: two requirements on one field are one
  $: unused = offered.filter((name) => !used.includes(name))
  // A row's own field, and those no other row has. Reassigned with what it
  // reads, so the template, which sees only this name, updates with them.
  $: choicesFor = (current: string) =>
    offered.filter((name) => name === current || !used.includes(name))

  // One picker per block: by its collection and the field holding it
  $: picker = pickerFor(collection, via)

  // A row being added, until its field is chosen
  let adding = false

  const blank = (name: string): Requirement =>
    fields[name].kind === "filter"
      ? { field: name, requirements: [] }
      : { field: name, values: [] }

  const replace = (index: number, requirement: Requirement) =>
    dispatch(
      "change",
      requirements.map((current, position) =>
        position === index ? requirement : current
      )
    )
</script>

<!-- Each line: the field, what it must be, its values, and its removal,
     each in a column of its own, so values wrapping never moves the rest -->
<div class="flex flex-col gap-2">
  <ul class="flex flex-col gap-2" data-collection={collection}>
    {#each requirements as requirement, index (requirement.field)}
      {@const field = fields[requirement.field]}
      <li class="flex flex-col gap-2" data-requirement={requirement.field}>
        <div class="flex items-start gap-2">
          <select
            id="{id}-{index}-field"
            aria-label={capital($_("policies.field"))}
            class="{selectClass} w-48 shrink-0"
            value={requirement.field}
            disabled={disabled || field?.required}
            on:change={(e) => replace(index, blank(e.currentTarget.value))}
          >
            {#each choicesFor(requirement.field) as name (name)}
              <option value={name} title={name}>{nameLabel(name)}</option>
            {/each}
          </select>
          {#if field?.kind === "filter"}
            <span class={wordClass}>{$_("policies.matches")}</span>
          {:else if field && "values" in requirement}
            <span class={wordClass}>
              {$_(field.kind === "enum" ? "policies.is" : "policies.is_one_of")}
            </span>
          {/if}
          <div class="flex-1 min-w-0">
            {#if field && field.kind !== "filter" && "values" in requirement}
              <ValuesInput
                id="{id}-{index}-values"
                {field}
                name={requirement.field}
                {collection}
                {picker}
                values={requirement.values}
                {disabled}
                on:change={(e) =>
                  replace(index, { field: requirement.field, values: e.detail })}
              />
            {/if}
          </div>
          {#if !disabled && !field?.required}
            <button
              type="button"
              class={iconButtonClass}
              aria-label={capital($_("policies.remove_requirement"))}
              on:click={() =>
                dispatch(
                  "change",
                  requirements.filter((_, position) => position !== index)
                )}
            >
              <Icon icon={deleteOutlineRounded} width="18" height="18" />
            </button>
          {/if}
        </div>
        {#if field?.kind === "filter" && "requirements" in requirement}
          <!-- One object of the field's collection meets all of these -->
          <div class="ml-4 pl-3 border-l-2 border-base-300">
            <svelte:self
              id="{id}-{index}"
              collection={field.collection}
              via={requirement.field}
              requirements={requirement.requirements}
              {disabled}
              on:change={(e) =>
                replace(index, { field: requirement.field, requirements: e.detail })}
            />
          </div>
        {/if}
      </li>
    {/each}
    {#if adding && !disabled}
      <li class="flex items-start gap-2" data-adding>
        <select
          id="{id}-new-field"
          aria-label={capital($_("policies.field"))}
          class="{selectClass} w-48 shrink-0"
          value=""
          on:change={(e) => {
            adding = false
            dispatch("change", [...requirements, blank(e.currentTarget.value)])
          }}
        >
          <option value="" disabled>{capital($_("policies.choose_field"))}</option>
          {#each unused as name (name)}
            <option value={name} title={name}>{nameLabel(name)}</option>
          {/each}
        </select>
        <div class="flex-1" />
        <button
          type="button"
          class={iconButtonClass}
          aria-label={capital($_("policies.remove_requirement"))}
          on:click={() => (adding = false)}
        >
          <Icon icon={deleteOutlineRounded} width="18" height="18" />
        </button>
      </li>
    {/if}
  </ul>
  {#if !disabled && !adding && unused.length}
    <div>
      <Button
        type="button"
        outline
        title={capital($_("policies.add_requirement"))}
        on:click={() => (adding = true)}
      />
    </div>
  {/if}
</div>
