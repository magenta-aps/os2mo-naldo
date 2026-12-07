<script lang="ts">
  import { _ } from "svelte-i18n"
  import { capital } from "$lib/utils/helpers"
  import { createEventDispatcher } from "svelte"
  import Icon from "@iconify/svelte"
  import deleteOutlineRounded from "@iconify/icons-material-symbols/delete-outline-rounded"
  import { GRAPHQL_VERSION_NAME } from "$lib/graphql/version"
  import ConditionEditor from "./ConditionEditor.svelte"

  export let id: string
  export let kind: "read" | "write"
  export let title: string
  // The collection, when the group heading does not already name it
  export let collection: string | undefined = undefined
  // A read grant's collection, which its condition filters
  export let readCollection: string | undefined = undefined
  export let options: string[]
  // Shown greyed and marked; still grantable, as some API clients still read them
  export let deprecated: string[] = []
  export let selected: string[]
  export let condition: string
  // The GraphQL version MO reads the condition's filters in
  export let version: string
  export let disabled = false
  export let missingCondition = false
  export let celError: string | undefined = undefined

  const dispatch = createEventDispatcher<{
    select: string[]
    condition: string
    remove: void
    useEditorVersion: void
  }>()

  // The editor's field lists and checks are of its own version only
  $: otherVersion = version !== GRAPHQL_VERSION_NAME

  $: allSelected =
    options.length > 0 && options.every((item) => selected.includes(item))
  $: someSelected = selected.length > 0 && !allSelected

  const toggle = (item: string, on: boolean) =>
    dispatch("select", on ? [...selected, item] : selected.filter((s) => s !== item))
</script>

<div
  class="flex flex-col gap-2 p-4 border border-base-300 rounded-sm"
  data-grant={kind}
>
  <fieldset aria-label={title}>
    <div class="flex items-center gap-4 pb-1">
      <span class="text-sm">
        {title}
        {#if collection}
          <span class="font-mono text-base-content/60">{collection}</span>
        {/if}
      </span>
      <span class="flex-1" />
      <span
        class="badge badge-sm font-mono {otherVersion
          ? 'badge-warning'
          : 'badge-ghost'}"
        data-version>{version}</span
      >
      {#if !disabled}
        <button
          type="button"
          class="btn btn-ghost btn-xs"
          aria-label={capital($_("policies.remove_grant"))}
          on:click={() => dispatch("remove")}
        >
          <Icon icon={deleteOutlineRounded} width="18" height="18" />
        </button>
      {/if}
    </div>

    {#if otherVersion}
      <div class="alert alert-warning py-2 mb-2 text-sm" data-other-version>
        <div class="flex flex-col items-start gap-2">
          <span>
            {capital(
              $_("policies.other_version", {
                values: { version, current: GRAPHQL_VERSION_NAME },
              })
            )}
            {#if kind === "read"}
              {capital(
                $_("policies.other_version_fields", {
                  values: { current: GRAPHQL_VERSION_NAME },
                })
              )}
            {/if}
            {capital(
              $_("policies.other_version_simple", {
                values: { current: GRAPHQL_VERSION_NAME },
              })
            )}
          </span>
          {#if !disabled}
            <button
              type="button"
              class="btn btn-xs"
              on:click={() => dispatch("useEditorVersion")}
            >
              {capital(
                $_("policies.use_version", {
                  values: { version: GRAPHQL_VERSION_NAME },
                })
              )}
            </button>
          {/if}
        </div>
      </div>
    {/if}

    <div>
      {#if !disabled && options.length}
        <label
          class="label flex items-center gap-4 py-2 px-4 rounded-lg text-sm text-base-content cursor-pointer hover:bg-base-200 transition-all"
        >
          <input
            type="checkbox"
            class="checkbox checkbox-primary rounded-sm"
            checked={allSelected}
            indeterminate={someSelected}
            on:change={() => dispatch("select", allSelected ? [] : options)}
          />
          <span class="label-text text-base-content">
            {capital($_(allSelected ? "deselect_all" : "select_all"))}
          </span>
        </label>
      {/if}
      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
        {#each options as item (item)}
          <label
            class="label flex items-center gap-4 py-2 px-4 rounded-lg min-w-0 text-sm text-base-content cursor-pointer hover:bg-base-200 transition-all"
          >
            <input
              type="checkbox"
              class="checkbox checkbox-primary rounded-sm shrink-0"
              checked={selected.includes(item)}
              {disabled}
              on:change={(e) => toggle(item, e.currentTarget.checked)}
            />
            <span
              class="label-text font-mono break-all {deprecated.includes(item)
                ? 'text-base-content/50'
                : 'text-base-content'}"
            >
              {item}
              {#if deprecated.includes(item)}
                <span class="font-sans text-xs">({$_("policies.deprecated")})</span>
              {/if}
            </span>
          </label>
        {/each}
      </div>
    </div>
  </fieldset>

  {#if !disabled && !selected.length}
    <p class="text-sm text-base-content/70" data-empty-grant>
      {capital($_("policies.empty_grant"))}
    </p>
  {/if}

  <ConditionEditor
    {id}
    {kind}
    collection={readCollection}
    mutators={kind === "write" ? selected : []}
    value={condition}
    on:change={(e) => dispatch("condition", e.detail)}
    missing={missingCondition}
    moError={celError}
    {version}
    {disabled}
  />
</div>
