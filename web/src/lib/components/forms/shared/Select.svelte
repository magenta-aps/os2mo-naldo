<script lang="ts">
  import { _ } from "svelte-i18n"
  import { capital } from "$lib/utils/helpers"
  import SvelteSelect from "svelte-select"
  import { afterUpdate } from "svelte"

  type Value = {
    uuid: string | null
    name: string
    user_key?: string | null
  }
  export let title: string | undefined = undefined
  export let id: string
  export let name: string | undefined = undefined
  export let iterable: Value[] | undefined = undefined
  // Do this to support built-in search with `searchable`
  $: mappedIterable = iterable
    ? iterable.map((obj) => ({
        ...obj,
        label: obj.name,
        value: obj.uuid,
      }))
    : []
  export let required = false
  export let placeholder: string = ""
  export let disabled = false
  export let startValue: Value | undefined = undefined
  export let value: Value | undefined = startValue || undefined
  export let isClearable: boolean | undefined = false
  export let extra_classes = ""
  export let errors: string[] = []
  export let searchable: boolean = true

  $: if (value) {
    if (value?.name) {
      name = value?.name
    } else if (value?.name === "") {
      name = value?.name
      // For some reason the `setTimeout` is needed, for the actual selection to be cleared and
      // then clear the value afterwards.
      setTimeout(() => (value = undefined), 1)
    }
  }
  afterUpdate(() => {
    // Workaround for when a select updates and the selected item should no longer be an option.
    // Blanks the name once: Svelte 5 counts every write as a change, so blanking
    // an already blank name re-runs this hook without end and starves the
    // timeout above that clears the value.
    if (
      value?.uuid &&
      value.name !== "" &&
      iterable &&
      !iterable?.some((item) => item.uuid === value?.uuid)
    ) {
      value.name = ""
    }
  })
  const itemId = "uuid" // Used by the component to differentiate between items

  const floatingConfig = {
    placement: "bottom-start",
    strategy: "fixed",
  }
</script>

<div class="pb-3 {extra_classes}">
  <div class="form-control w-full pb-1 text-base-content">
    {#if title || required}
      <label for={id} class="text-sm pb-1">
        {title ? title : ""}
        {required ? "*" : ""}
      </label>
    {/if}
    <SvelteSelect
      --font-size="1rem"
      --height="2rem"
      --item-padding="0.25rem 0.75rem 0.25rem 0.75rem"
      --item-height="auto"
      --item-line-height="auto"
      --value-container-padding="0rem"
      --clear-select-height="1.5rem"
      --clear-select-width="1.5rem"
      --border-radius="0.25rem"
      --padding="0 0 0 0.75rem"
      id="select"
      {floatingConfig}
      hasError={errors.length ? true : false}
      {disabled}
      {itemId}
      showChevron={true}
      clearable={isClearable}
      {placeholder}
      items={mappedIterable}
      {searchable}
      clearFilterTextOnBlur={false}
      bind:value
      on:change
      on:clear
    >
      <div slot="item" let:item class="cursor-pointer">
        {item.name}
      </div>

      <div slot="selection" let:selection class="cursor-pointer">
        {selection.name}
      </div>
    </SvelteSelect>
  </div>
  {#if value}
    <input hidden {id} name={id} bind:value={value.uuid} />
  {/if}
  {#each errors as error}
    {#if error === "required"}
      <span class="text-xs text-error"
        >{$_("validation.is_required", { values: { field: title } })}</span
      >
    {/if}
  {/each}
</div>
