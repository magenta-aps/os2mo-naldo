<script lang="ts">
  import { _ } from "svelte-i18n"
  import { capital } from "$lib/utils/helpers"
  import { createEventDispatcher } from "svelte"
  import Search from "$lib/components/search/Search.svelte"
  import { createQuery } from "$lib/http/query"
  import { today } from "$lib/utils/date"
  import {
    fetchNames,
    fetchOptions,
    isMoUuid,
    type Option,
    type Picker,
  } from "./pickers"
  import TextValueInput from "./TextValueInput.svelte"
  import ValueChip from "./ValueChip.svelte"
  import { selectClass } from "./controls"

  export let id: string
  // Whose objects the uuids are
  export let collection: string
  export let picker: Picker
  export let values: string[]
  export let disabled = false

  const dispatch = createEventDispatcher<{ change: string[] }>()

  const options = createQuery<Option[]>([])
  $: options.run((signal) => fetchOptions(picker, signal))
  // Those not picked already
  $: choices = ($options.data ?? []).filter((option) => !values.includes(option.uuid))

  // Names of what was picked before, which a search or a paste has no list of
  const names = createQuery<Record<string, string>>({})
  $: names.run((signal) => fetchNames(collection, values, signal))

  // Names picked in this session, known before their lookup returns
  let picked: Record<string, string> = {}
  $: nameOf = (uuid: string) =>
    picked[uuid] ??
    $options.data?.find((option) => option.uuid === uuid)?.name ??
    $names.data?.[uuid]
  // Until the lookup answers, a uuid without a name is not shown, as its name
  // would replace it a moment later
  $: labelOf = (uuid: string) => nameOf(uuid) ?? ($names.loading ? "…" : uuid)

  const add = (uuid: string, name?: string) => {
    if (name) picked = { ...picked, [uuid]: name }
    if (!values.includes(uuid)) dispatch("change", [...values, uuid])
  }

  // A policy is not dated: units and employees are found as they are today
  const now = today()

  // What the search found, cleared once added, as the navbar's search does
  let found: { uuid: string; name: string } | undefined
</script>

<div class="flex flex-col gap-2">
  {#if values.length}
    <div class="flex flex-wrap items-center gap-1 min-h-8">
      {#each values as value (value)}
        <ValueChip
          {value}
          label={labelOf(value)}
          mono={labelOf(value) === value}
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
      {#if picker.kind === "org-unit" || picker.kind === "employee"}
        <Search
          id="{id}-search"
          type={picker.kind}
          title=""
          bare
          at={now}
          extra_classes="w-64"
          bind:value={found}
          on:change={(e) => {
            add(e.detail.uuid, e.detail.name)
            found = undefined
          }}
        />
      {:else if picker.kind !== "uuid"}
        <select
          id="{id}-choice"
          class={selectClass}
          value=""
          disabled={$options.loading && !$options.data?.length}
          on:change={(e) => {
            const uuid = e.currentTarget.value
            add(uuid, $options.data?.find((option) => option.uuid === uuid)?.name)
            e.currentTarget.value = ""
          }}
        >
          <option value="" disabled>{capital($_("policies.choose_value"))}</option>
          {#each choices as option (option.uuid)}
            <option value={option.uuid}>{option.name}</option>
          {/each}
        </select>
      {/if}
      <!-- Also what no picker offers: a unit that only starts later, a class of
           no particular facet, anything Naldo has no picker for -->
      <TextValueInput
        {id}
        placeholder={capital($_("policies.paste_uuid"))}
        accepts={isMoUuid}
        rejection={capital($_("policies.invalid_uuid"))}
        on:add={(e) => add(e.detail)}
      />
    </div>
  {/if}
  {#if $options.error}
    <span class="text-xs text-error">{capital($_("policies.options_failed"))}</span>
  {/if}
</div>
