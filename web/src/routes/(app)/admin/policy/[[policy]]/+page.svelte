<script lang="ts">
  import { _ } from "svelte-i18n"
  import { capital } from "$lib/utils/helpers"
  import { page } from "$app/stores"
  import { get } from "svelte/store"
  import { gql } from "graphql-request"
  import { v4 as uuidv4 } from "uuid"
  import { graphQLClient } from "$lib/http/client"
  import { createQuery } from "$lib/http/query"
  import { policyCopy } from "$lib/stores/policyCopy"
  import Skeleton from "$lib/components/forms/shared/Skeleton.svelte"
  import PolicyForm from "$lib/components/admin/policies/PolicyForm.svelte"
  import {
    copyDraft,
    emptyDraft,
    fromPolicy,
    isAccessDenied,
    isDraft,
    type PolicyDraft,
    type PolicyLoad,
  } from "$lib/utils/policies"
  import { PolicyDocument } from "./query.generated"

  gql`
    query Policy($uuid: UUID!) {
      policies(filter: { uuids: [$uuid] }) {
        objects {
          uuid
          name
          description
          active
          managed
          selectors {
            kind
            value
          }
          read_rules {
            collection
            fields
            condition
            graphql_version
          }
          write_rules {
            mutator
            condition
            graphql_version
          }
        }
      }
    }
  `

  // Without a uuid the page creates a policy: an empty one, or the copy "Copy
  // policy" handed over. policy_declare creates it, as no policy has its uuid.
  const makeNewDraft = () => {
    const handedOver = get(policyCopy)
    policyCopy.set(undefined)
    const uuid = uuidv4()
    if (!handedOver) return emptyDraft(uuid)
    const name = get(_)("policies.copy_name", { values: { name: handedOver.name } })
    return copyDraft(handedOver, uuid, name)
  }

  // Only a new uuid reruns these: $page also changes for other reasons, and a
  // rerun replaces the draft, losing the user's edits. SvelteKit keeps this
  // page when only the uuid changes, such as for "Copy policy".
  $: policyUuid = $page.params.policy
  $: isCreate = !policyUuid
  let newDraft: PolicyDraft | undefined
  $: newDraft = isCreate ? makeNewDraft() : undefined

  const policy = createQuery<PolicyLoad>()
  $: if (policyUuid)
    policy.run((signal) =>
      graphQLClient(signal)
        .request(PolicyDocument, { uuid: policyUuid })
        .then((res) => {
          const found = res.policies.objects[0]
          return found ? fromPolicy(found) : "missing"
        })
        .catch((err) => {
          if (isAccessDenied(err)) return "no_access"
          throw err
        })
    )

  $: draft = newDraft ?? (isDraft($policy.data) ? $policy.data : undefined)
  // Whether the policy is managed is only known once it has loaded, so the
  // title waits for it rather than guessing
  $: title = !draft
    ? ""
    : draft.managed
    ? draft.name
    : capital(
        $_(isCreate ? "create_item" : "edit_item", {
          values: { item: $_("policy", { values: { n: 1 } }) },
        })
      )
</script>

<title>{title ? `${title} | ` : ""}OS2mo</title>

<div class="flex align-center px-6 pt-6 pb-4">
  <h3 class="flex-1">
    {#if title}{title}{:else}&nbsp;{/if}
  </h3>
</div>

<div class="divider p-0 m-0 mb-4 w-full" />

{#if draft}
  <!-- A fresh form for each policy, as the page itself stays when only the uuid changes -->
  {#key draft.uuid}
    <PolicyForm {draft} {isCreate} />
  {/key}
{:else if $policy.data === "missing" || $policy.data === "no_access" || $policy.error}
  <div class="mx-6">
    <p class="text-sm text-error">
      {capital(
        $policy.data === "missing"
          ? $_("no_item", { values: { item: $_("policy", { values: { n: 0 } }) } })
          : $_($policy.data === "no_access" ? "policies.no_access" : "load_error")
      )}
    </p>
  </div>
{:else}
  <div class="mx-6">
    <div class="sm:w-full xl:w-3/4 bg-base-200 rounded-sm p-8">
      <Skeleton />
      <Skeleton />
      <Skeleton />
    </div>
  </div>
{/if}
