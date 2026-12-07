<script lang="ts">
  import { _ } from "svelte-i18n"
  import Button from "$lib/components/shared/Button.svelte"
  import { capital } from "$lib/utils/helpers"
  import { createEventDispatcher } from "svelte"
  import Icon from "@iconify/svelte"
  import deleteOutlineRounded from "@iconify/icons-material-symbols/delete-outline-rounded"
  import { sharedArgs, type ArgRequirement } from "$lib/utils/policyConditions"
  import { findCollectionGroup } from "$lib/utils/policies"
  import { groupLabel } from "../labels"
  import RequirementList from "./RequirementList.svelte"
  import { iconButtonClass, nameLabel, selectClass, wordClass } from "./controls"

  export let id: string
  // The mutators of the grant, which share its condition
  export let mutators: string[]
  export let condition: ArgRequirement[]
  export let disabled = false

  const dispatch = createEventDispatcher<{ change: ArgRequirement[] }>()

  $: args = sharedArgs(mutators)
  $: paths = Object.keys(args).sort()
  $: used = condition.map(({ path }) => path)
  $: unused = paths.filter((path) => !used.includes(path))
  // A block's own path, and those no other block has. Reassigned with what it
  // reads, so the template, which sees only this name, updates with them.
  $: choicesFor = (current: string) =>
    paths.filter((path) => path === current || !used.includes(path))

  // A block being added, until its sent value is chosen
  let adding = false

  const replace = (index: number, arg: ArgRequirement) =>
    dispatch(
      "change",
      condition.map((current, position) => (position === index ? arg : current))
    )

  const remove = (index: number) =>
    dispatch(
      "change",
      condition.filter((_, position) => position !== index)
    )
</script>

{#if !paths.length && !condition.length}
  <p class="text-sm text-base-content/70" data-no-shared-args>
    {capital($_("policies.no_shared_args"))}
  </p>
{:else}
  <div class="flex flex-col gap-3">
    <ul class="flex flex-col gap-3">
      {#each condition as arg, index (arg.path)}
        {@const collection = args[arg.path]}
        <li class="flex flex-col gap-2" data-arg={arg.path}>
          <div class="flex items-start gap-2">
            <span class={wordClass}>{capital($_("policies.sent_value"))}</span>
            {#if collection}
              <select
                id="{id}-{index}-path"
                aria-label={capital($_("policies.sent_value"))}
                class={selectClass}
                value={arg.path}
                {disabled}
                on:change={(e) =>
                  replace(index, { path: e.currentTarget.value, requirements: [] })}
              >
                {#each choicesFor(arg.path) as path (path)}
                  <option value={path} title={path}>{nameLabel(path)}</option>
                {/each}
              </select>
              <span class="{wordClass} flex-1">
                {$_("policies.sent_value_is", {
                  values: {
                    collection: groupLabel(findCollectionGroup(collection), $_, 1),
                  },
                })}
              </span>
            {:else}
              <!-- Ticking a mutator that lacks it leaves it unchecked for that one -->
              <span class={wordClass} title={arg.path}>{nameLabel(arg.path)}</span>
              <span class="{wordClass} flex-1 text-error" data-not-shared>
                {$_("policies.not_shared_arg")}
              </span>
            {/if}
            {#if !disabled}
              <button
                type="button"
                class={iconButtonClass}
                aria-label={capital($_("policies.remove_requirement"))}
                on:click={() => remove(index)}
              >
                <Icon icon={deleteOutlineRounded} width="18" height="18" />
              </button>
            {/if}
          </div>
          {#if collection}
            <!-- The filter's own uuids are the sent value, whose name tells
                 which facet's classes it takes -->
            <div class="ml-4 pl-3 border-l-2 border-base-300">
              <RequirementList
                id="{id}-{index}"
                {collection}
                requirements={arg.requirements}
                via={arg.path.split(".").at(-1)}
                excluded={["uuids"]}
                {disabled}
                on:change={(e) =>
                  replace(index, { path: arg.path, requirements: e.detail })}
              />
            </div>
          {/if}
        </li>
      {/each}
      {#if adding && !disabled}
        <li class="flex items-start gap-2" data-adding>
          <span class={wordClass}>{capital($_("policies.sent_value"))}</span>
          <select
            id="{id}-new-path"
            aria-label={capital($_("policies.sent_value"))}
            class={selectClass}
            value=""
            on:change={(e) => {
              adding = false
              dispatch("change", [
                ...condition,
                { path: e.currentTarget.value, requirements: [] },
              ])
            }}
          >
            <option value="" disabled
              >{capital($_("policies.choose_sent_value"))}</option
            >
            {#each unused as path (path)}
              <option value={path} title={path}>{nameLabel(path)}</option>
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
          title={capital($_("policies.add_sent_value"))}
          on:click={() => (adding = true)}
        />
      </div>
    {/if}
  </div>
{/if}
