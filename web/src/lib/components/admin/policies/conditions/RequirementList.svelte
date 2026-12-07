<script lang="ts">
  import { _ } from "svelte-i18n"
  import { capital } from "$lib/utils/helpers"
  import { createEventDispatcher } from "svelte"
  import Icon from "@iconify/svelte"
  import deleteOutlineRounded from "@iconify/icons-material-symbols/delete-outline-rounded"
  import { filters } from "$lib/graphql/policyConditions.generated"
  import type { Requirement } from "$lib/utils/policyConditions"
  import ValuesInput from "./ValuesInput.svelte"

  export let id: string
  // Whose filter the requirements are on
  export let collection: string
  export let requirements: Requirement[]
  // Fields of the filter set elsewhere, like a sent value's own `uuids`
  export let excluded: string[] = []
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

<ul class="flex flex-col gap-2" data-collection={collection}>
  {#each requirements as requirement, index (requirement.field)}
    {@const field = fields[requirement.field]}
    <li class="flex flex-col gap-1" data-requirement={requirement.field}>
      <div class="flex flex-wrap items-center gap-2">
        <select
          id="{id}-{index}-field"
          aria-label={capital($_("policies.field"))}
          class="select select-bordered select-sm font-mono"
          value={requirement.field}
          disabled={disabled || field?.required}
          on:change={(e) => replace(index, blank(e.currentTarget.value))}
        >
          {#each choicesFor(requirement.field) as name (name)}
            <option value={name}>{name}</option>
          {/each}
        </select>
        {#if field?.kind === "filter"}
          <span class="text-sm">{$_("policies.matches")}</span>
        {:else if field && "values" in requirement}
          <span class="text-sm">
            {$_(field.kind === "enum" ? "policies.is" : "policies.is_one_of")}
          </span>
          <ValuesInput
            id="{id}-{index}-values"
            {field}
            values={requirement.values}
            {disabled}
            on:change={(e) =>
              replace(index, { field: requirement.field, values: e.detail })}
          />
        {/if}
        {#if !disabled && !field?.required}
          <button
            type="button"
            class="btn btn-ghost btn-xs"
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
    <li class="flex items-center gap-2" data-adding>
      <select
        id="{id}-new-field"
        aria-label={capital($_("policies.field"))}
        class="select select-bordered select-sm font-mono"
        value=""
        on:change={(e) => {
          adding = false
          dispatch("change", [...requirements, blank(e.currentTarget.value)])
        }}
      >
        <option value="" disabled>{$_("policies.choose_field")}</option>
        {#each unused as name (name)}
          <option value={name}>{name}</option>
        {/each}
      </select>
      <button
        type="button"
        class="btn btn-ghost btn-xs"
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
    <button type="button" class="btn btn-ghost btn-xs" on:click={() => (adding = true)}>
      + {$_("policies.add_requirement")}
    </button>
  </div>
{/if}
