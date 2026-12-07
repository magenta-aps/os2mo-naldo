<script lang="ts">
  import { _ } from "svelte-i18n"
  import { capital } from "$lib/utils/helpers"
  import { Collection } from "$lib/graphql/types"
  import {
    filterGrantsByGroup,
    filterMutatorsByGroup,
    newReadGrant,
    newWriteGrant,
    type GroupKey,
    type PolicyDraft,
  } from "$lib/utils/policies"
  import { groupLabel } from "./labels"
  import GrantBlock from "./GrantBlock.svelte"
  import { collectionFields } from "$lib/graphql/collectionFields.generated"
  import { createEventDispatcher } from "svelte"
  import Icon from "@iconify/svelte"
  import deleteOutlineRounded from "@iconify/icons-material-symbols/delete-outline-rounded"
  import { GRAPHQL_VERSION_NAME } from "$lib/graphql/version"
  import Button from "$lib/components/shared/Button.svelte"

  export let group: GroupKey
  export let draft: PolicyDraft
  export let disabled = false
  // Errors show only after a submit, so an untouched form is not red
  export let missingConditions: Set<number> | undefined = undefined
  // MO's explanation of conditions it refused, by grant id
  export let celErrors: Map<number, string> | undefined = undefined

  const dispatch = createEventDispatcher<{ remove: void }>()

  const isCollection = Object.values(Collection).includes(group as Collection)
  const mutators = filterMutatorsByGroup(group)

  $: ({ reads, writes } = filterGrantsByGroup(draft, group))
  // Closed if it grants something, as the badges on the summary sum it up and a
  // policy granting much would otherwise be pages long. Open if empty, as an
  // empty row was just picked from the list to grant something in.
  const initial = filterGrantsByGroup(draft, group)
  let open = !(initial.reads.length || initial.writes.length)

  // The row's mutators, plus any the grant has that the row does not offer
  const mutatorOptions = (ticked: string[]) =>
    [...new Set([...mutators, ...ticked])].sort()

  // Current fields first, then deprecated ones, then any a rule has that MO
  // does not list
  const known = collectionFields[group] ?? { fields: [], deprecated: [] }
  const fieldOptions = (picked: string[]) => [
    ...known.fields,
    ...known.deprecated,
    ...picked
      .filter((f) => !known.fields.includes(f) && !known.deprecated.includes(f))
      .sort(),
  ]

  // Grants are edited in place (grant.fields = …), which Svelte does not see as
  // a change to `draft`; assigning it to itself tells Svelte, and the form, that
  // it changed
  const update = () => (draft = draft)

  const addRead = () => (draft.reads = [...draft.reads, newReadGrant(group)])
  const addWrite = () => (draft.writes = [...draft.writes, newWriteGrant(group)])
  const removeRead = (id: number) =>
    (draft.reads = draft.reads.filter((g) => g.id !== id))
  const removeWrite = (id: number) =>
    (draft.writes = draft.writes.filter((g) => g.id !== id))

  $: readFields = new Set(reads.flatMap((g) => g.fields)).size
  $: writeMutators = new Set(writes.flatMap((g) => g.mutators)).size
</script>

<!-- DaisyUI isolates a collapse, which would keep a value picker's dropdown
     list under the form's sticky Save bar whatever its z-index -->
<details
  class="collapse collapse-arrow bg-base-100 border border-base-300 rounded-sm"
  style="isolation: auto"
  bind:open
  data-group={group}
>
  <summary class="collapse-title flex flex-wrap items-center gap-x-3 gap-y-1 pr-12">
    <span class="text-base">{capital(groupLabel(group, $_))}</span>
    {#if isCollection}
      <span class="font-mono text-xs text-base-content/60">{group}</span>
    {/if}
    <span class="flex-1" />
    {#if readFields}
      <span class="badge badge-sm badge-primary badge-outline">
        {$_("policies.read_summary", { values: { n: readFields } })}
      </span>
    {/if}
    {#if writeMutators}
      <span class="badge badge-sm badge-primary badge-outline">
        {$_("policies.write_summary", { values: { n: writeMutators } })}
      </span>
    {/if}
    {#if !disabled}
      <!-- Not a toggle of the row, which a click in its summary would be -->
      <button
        type="button"
        class="btn btn-ghost btn-xs"
        aria-label={capital(
          $_("policies.remove_group", { values: { group: groupLabel(group, $_) } })
        )}
        on:click|preventDefault|stopPropagation={() => dispatch("remove")}
      >
        <Icon icon={deleteOutlineRounded} width="18" height="18" />
      </button>
    {/if}
  </summary>

  <div class="collapse-content flex flex-col gap-2">
    {#if isCollection || reads.length}
      <div class="divider divider-start text-sm m-0">
        {capital($_("policies.read"))}
      </div>
      {#if reads.length > 1}
        <p class="text-sm text-base-content/70">{capital($_("policies.read_any"))}</p>
      {/if}
      {#each reads as grant (grant.id)}
        <GrantBlock
          id="policy-read-{grant.id}"
          kind="read"
          title={capital($_("fields"))}
          collection={isCollection ? undefined : grant.collection}
          readCollection={grant.collection}
          options={fieldOptions(grant.fields)}
          deprecated={known.deprecated}
          selected={grant.fields}
          condition={grant.condition}
          version={grant.graphql_version}
          missingCondition={missingConditions?.has(grant.id) ?? false}
          celError={celErrors?.get(grant.id)}
          {disabled}
          on:select={(e) => {
            grant.fields = e.detail
            update()
          }}
          on:condition={(e) => {
            grant.condition = e.detail
            update()
          }}
          on:useEditorVersion={() => {
            grant.graphql_version = GRAPHQL_VERSION_NAME
            update()
          }}
          on:remove={() => removeRead(grant.id)}
        />
      {/each}
      {#if !disabled && isCollection}
        <div>
          <Button
            type="button"
            outline={true}
            title={capital($_("policies.add_read"))}
            on:click={addRead}
          />
        </div>
      {/if}
    {/if}

    {#if mutators.length || writes.length}
      <div class="divider divider-start text-sm m-0">
        {capital($_("policies.write"))}
      </div>
      {#if writes.length > 1}
        <p class="text-sm text-base-content/70">{capital($_("policies.write_any"))}</p>
      {/if}
      {#each writes as grant (grant.id)}
        <GrantBlock
          id="policy-write-{grant.id}"
          kind="write"
          title={capital($_("policies.mutators"))}
          options={mutatorOptions(grant.mutators)}
          selected={grant.mutators}
          condition={grant.condition}
          version={grant.graphql_version}
          missingCondition={missingConditions?.has(grant.id) ?? false}
          celError={celErrors?.get(grant.id)}
          {disabled}
          on:select={(e) => {
            grant.mutators = e.detail
            update()
          }}
          on:condition={(e) => {
            grant.condition = e.detail
            update()
          }}
          on:useEditorVersion={() => {
            grant.graphql_version = GRAPHQL_VERSION_NAME
            update()
          }}
          on:remove={() => removeWrite(grant.id)}
        />
      {/each}
      {#if !disabled && mutators.length}
        <div>
          <Button
            type="button"
            outline={true}
            title={capital($_("policies.add_write"))}
            on:click={addWrite}
          />
        </div>
      {/if}
    {/if}
  </div>
</details>
