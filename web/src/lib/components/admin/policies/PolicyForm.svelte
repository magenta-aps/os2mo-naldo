<script lang="ts">
  import { _ } from "svelte-i18n"
  import { tick } from "svelte"
  import { capital } from "$lib/utils/helpers"
  import { base } from "$app/paths"
  import { goto } from "$app/navigation"
  import { policyCopy } from "$lib/stores/policyCopy"
  import { gql } from "graphql-request"
  import { graphQLClient } from "$lib/http/client"
  import { success, error } from "$lib/stores/alert"
  import Input from "$lib/components/forms/shared/Input.svelte"
  import TextArea from "$lib/components/forms/shared/TextArea.svelte"
  import ActiveToggle from "$lib/components/forms/shared/ActiveToggle.svelte"
  import Button from "$lib/components/shared/Button.svelte"
  import Select from "$lib/components/forms/shared/Select.svelte"
  import { env } from "$lib/env"
  import { groupLabel } from "./labels"
  import RolesInput from "./RolesInput.svelte"
  import PermissionGroup from "./PermissionGroup.svelte"
  import {
    findCelErrors,
    findRuleSources,
    validateDraft,
    hasErrors,
    toState,
    visibleGroups,
    addableGroups,
    removeGroup,
    type GroupKey,
    type PolicyDraft,
    type RuleSources,
  } from "$lib/utils/policies"
  import { DeclarePolicyDocument } from "./query.generated"
  import type { PolicyStateInput } from "$lib/graphql/types"

  gql`
    mutation DeclarePolicy($uuid: UUID!, $state: PolicyStateInput) {
      policy_declare(uuid: $uuid, state: $state) {
        uuid
      }
    }
  `

  export let draft: PolicyDraft
  export let isCreate: boolean

  $: readonly = draft.managed
  $: validation = validateDraft(draft)
  let submitted = false
  // Conditions MO refused on the last save, by grant id, until the next edit
  let celErrors = new Map<number, string>()
  $: draft, (celErrors = new Map())

  let formElement: HTMLFormElement

  // Rows stay on screen, even without grants, until removed with their own bin:
  // those the policy had when it opened, and those picked from the list since
  let shown: GroupKey[] = visibleGroups(draft)
  let choice: { uuid: string | null; name: string } | undefined
  const dropGroup = (group: GroupKey) => {
    draft = removeGroup(draft, group)
    shown = shown.filter((other) => other !== group)
  }
  const addGroup = (group: GroupKey) => {
    shown = [...shown, group]
    choice = undefined
  }

  // An error can sit in a closed group, out of sight
  const showErrors = async () => {
    await tick()
    const errorElements = [...formElement.querySelectorAll(".text-error, .input-error")]
    for (const group of formElement.querySelectorAll("details")) {
      if (errorElements.some((el) => group.contains(el))) group.open = true
    }
    await tick()
    errorElements[0]?.scrollIntoView({ block: "center", behavior: "smooth" })
  }

  // The name MO has, for deleting: the name field may hold unsaved edits
  const savedName = draft.name

  const copy = () => {
    policyCopy.set(structuredClone(draft))
    goto(`${base}/admin/policy`)
  }

  // Set while a save or delete runs, and kept after one succeeds until the
  // redirect leaves the page: a second request could land after the first and
  // decide the policy's state
  let busy = false

  // Saving and deleting both declare the policy's state; null deletes it
  // The rule sources are taken with the state: the draft can change while the
  // request runs, and MO names refused conditions by their rule's position
  const declare = async (
    state: PolicyStateInput | null,
    message: string,
    sources?: RuleSources
  ) => {
    busy = true
    try {
      await graphQLClient().request(DeclarePolicyDocument, { uuid: draft.uuid, state })
      $success = { message, redirect: `${base}/admin/policies` }
    } catch (err) {
      busy = false
      const found = sources && findCelErrors(sources, err)
      if (found?.byGrant.size) {
        celErrors = found.byGrant
        showErrors()
      }
      if (!found?.complete) $error = { message: err }
    }
  }

  const submit = () => {
    submitted = true
    if (hasErrors(validation)) return showErrors()
    const done = isCreate ? "success_create_item" : "success_edit_item"
    const item = $_("policy", { values: { n: 0 } })
    declare(
      toState(draft),
      capital($_(done, { values: { item, name: draft.name.trim() } })),
      findRuleSources(draft)
    )
  }

  const remove = () => {
    const name = savedName
    if (!window.confirm(capital($_("policies.delete_confirm", { values: { name } }))))
      return
    declare(null, capital($_("policies.deleted", { values: { name } })))
  }
</script>

<!-- Dropdown lists open over the sticky Save bar (z-10) -->
<form
  class="mx-6 pb-12 flex flex-col gap-4"
  style="--list-z-index: 20"
  on:submit|preventDefault={submit}
  bind:this={formElement}
>
  {#if readonly}
    <div role="alert" class="alert alert-info rounded-sm sm:w-full xl:w-3/4">
      {capital($_("policies.managed_help"))}
    </div>
  {/if}

  <div class="sm:w-full xl:w-3/4 bg-base-200 rounded-sm">
    <div class="p-8">
      <Input
        title={capital($_("name"))}
        id="name"
        bind:value={draft.name}
        errors={submitted && validation.nameMissing ? ["required"] : []}
        required={true}
        disabled={readonly}
      />
      <TextArea
        title={capital($_("description"))}
        id="description"
        bind:value={draft.description}
        disabled={readonly}
      />
      <ActiveToggle id="active" bind:checked={draft.active} disabled={readonly} />
      <RolesInput bind:roles={draft.roles} disabled={readonly} />

      <div class="divider p-0 m-0 my-2 w-full" />

      <p class="text-sm pb-1">{capital($_("policies.permissions"))}</p>
      <p class="text-sm text-base-content/70 pb-4">
        {capital($_("policies.permissions_help"))}
      </p>
      <div class="flex flex-col gap-2">
        {#each visibleGroups(draft, shown) as group (group)}
          <PermissionGroup
            {group}
            bind:draft
            disabled={readonly}
            missingConditions={submitted ? validation.missingConditions : undefined}
            {celErrors}
            on:remove={() => dropGroup(group)}
          />
        {:else}
          <p class="text-sm text-base-content/70">
            {capital($_("policies.no_permissions"))}
          </p>
        {/each}
      </div>
      {#if !readonly}
        <div class="pt-4">
          <Select
            title={capital($_("policies.add_group"))}
            id="policy-add-group"
            bind:value={choice}
            iterable={addableGroups(draft, shown).map((group) => ({
              uuid: group,
              name: capital(groupLabel(group, $_)),
            }))}
            on:change={(e) => addGroup(e.detail.uuid)}
          />
        </div>
      {/if}
    </div>
  </div>

  {#if (submitted && hasErrors(validation)) || celErrors.size}
    <p class="text-sm text-error">{capital($_("policies.fix_errors"))}</p>
  {/if}

  <div
    class="sticky {env.PUBLIC_ENVIRONMENT === 'prod'
      ? 'bottom-0'
      : 'bottom-7'} z-10 flex py-3 gap-4 sm:w-full xl:w-3/4 bg-base-100 border-t border-base-300"
  >
    {#if !readonly}
      <Button
        type="submit"
        disabled={busy}
        title={capital(
          isCreate
            ? $_("create_item", {
                values: { item: $_("policy", { values: { n: 1 } }) },
              })
            : $_("save")
        )}
      />
    {/if}
    <Button
      type="button"
      title={capital($_(readonly ? "back" : "cancel"))}
      outline={true}
      href="{base}/admin/policies"
    />
    {#if !isCreate}
      <Button
        type="button"
        title={capital($_("policies.copy"))}
        outline={true}
        on:click={copy}
      />
    {/if}
    <span class="flex-1" />
    {#if !isCreate && !readonly}
      <Button
        type="button"
        title={capital($_("policies.delete"))}
        outline={true}
        danger={true}
        disabled={busy}
        on:click={remove}
      />
    {/if}
  </div>
</form>
