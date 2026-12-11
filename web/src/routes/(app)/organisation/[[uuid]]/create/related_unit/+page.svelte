<script lang="ts">
  import { Temporal } from "temporal-polyfill"
  import { moValidityFrom } from "$lib/utils/date"
  import { earlierEnd, laterStart, type ValidityBounds } from "$lib/utils/validities"
  import { _ } from "svelte-i18n"
  import { capital } from "$lib/utils/helpers"
  import EndDateInput from "$lib/components/forms/shared/EndDateInput.svelte"
  import StartDateInput from "$lib/components/forms/shared/StartDateInput.svelte"
  import Error from "$lib/components/alerts/Error.svelte"
  import Button from "$lib/components/shared/Button.svelte"
  import Search from "$lib/components/search/Search.svelte"
  import { enhance } from "$app/forms"
  import type { SubmitFunction } from "./$types"
  import { base } from "$app/paths"
  import { success, error } from "$lib/stores/alert"
  import { graphQLClient } from "$lib/http/client"
  import { CreateRelatedUnitDocument } from "./query.generated"
  import { gql } from "graphql-request"
  import { page } from "$app/stores"
  import { date } from "$lib/stores/date"
  import { form, field } from "svelte-forms"
  import { required } from "svelte-forms/validators"
  import { createQuery } from "$lib/http/query"
  import { getValidities } from "$lib/http/getValidities"

  gql`
    mutation CreateRelatedUnit($input: RelatedUnitCreateInput!, $date: DateTime!) {
      related_unit_create(input: $input) {
        current(at: $date) {
          org_units {
            uuid
            name
          }
        }
      }
    }
  `

  let startDate: Temporal.ZonedDateTime | null | undefined = moValidityFrom($date)
  let toDate: Temporal.ZonedDateTime | null | undefined
  let relatedUnit: { uuid: string; name: string } | undefined

  const fromDate = field<Temporal.ZonedDateTime | null | undefined>("from", undefined, [
    required(),
  ])
  const unit = field<string | undefined>("related_unit", undefined, [required()])
  const svelteForm = form(fromDate, unit)

  // A unit related to itself is not a relation: RelatedUnitsTable picks the
  // counterpart by excluding the origin, so it would render as a blank row.
  $: isSelfRelation = !!relatedUnit && relatedUnit.uuid === $page.params.uuid

  const handler: SubmitFunction =
    () =>
    async ({ result }) => {
      await svelteForm.validate()
      if ($svelteForm.valid) {
        if (result.type === "success" && result.data) {
          try {
            await graphQLClient().request(CreateRelatedUnitDocument, {
              input: result.data,
              date: result.data.validity.from,
            })
            $success = {
              message: capital(
                $_("success_create_item", {
                  values: {
                    item: $_("related_unit", { values: { n: 0 } }),
                    name: relatedUnit?.name,
                  },
                })
              ),
              uuid: $page.params.uuid,
              type: "organisation",
            }
          } catch (err) {
            $error = { message: err }
          }
        }
      }
    }

  // Datepicker bounds for the origin unit. See the employee edit engagement
  // form for the query pattern and its trade-offs.
  const validities = createQuery<ValidityBounds>({ from: null, to: null })
  $: if ($page.params.uuid) {
    const orgUnitUuid = $page.params.uuid
    validities.run((signal) => getValidities(orgUnitUuid, signal))
  } else {
    validities.run(async () => ({ from: null, to: null }))
  }

  // ...and for the unit picked on the other side of the relation. Only fetched
  // once something is picked; until then the relation has no second end date.
  const relatedValidities = createQuery<ValidityBounds>({ from: null, to: null })
  $: if (relatedUnit?.uuid) {
    const relatedUuid = relatedUnit.uuid
    relatedValidities.run((signal) => getValidities(relatedUuid, signal))
  } else {
    relatedValidities.run(async () => ({ from: null, to: null }))
  }

  // The relation outlives neither unit, so the end date is capped by whichever
  // of the two ends first.
  //
  // `data` survives a refetch and a failure, so `to` alone cannot say whether a
  // unit has no end or whether we simply have not loaded one; only a settled
  // query means "no end". An unresolved bound would otherwise widen the cap and
  // offer dates MO goes on to reject, so the end date is locked until both
  // queries have answered.
  $: boundsLoading = $validities.loading || $relatedValidities.loading
  // Neither query re-runs on its own, so a failure is permanent for this page:
  // lock nothing on it, or the form strands. Present no bound instead, say so,
  // and let the backend judge the dates.
  $: boundsError = $validities.error || $relatedValidities.error
  $: knownRelated =
    boundsLoading || boundsError || !relatedUnit ? undefined : $relatedValidities.data
  $: maxEnd =
    boundsLoading || boundsError
      ? null
      : earlierEnd($validities.data?.to ?? null, knownRelated?.to ?? null)
  // ...and it starts once both exist, so the start is the later of the two.
  $: minStart =
    boundsLoading || boundsError
      ? null
      : laterStart($validities.data?.from ?? null, knownRelated?.from ?? null)
</script>

<title
  >{capital(
    $_("create_item", {
      values: { item: $_("related_unit", { values: { n: 1 } }) },
    })
  )} | OS2mo</title
>

<div class="flex align-center px-6 pt-6 pb-4">
  <h3 class="flex-1">
    {capital(
      $_("create_item", {
        values: { item: $_("related_unit", { values: { n: 1 } }) },
      })
    )}
  </h3>
</div>

<div class="divider p-0 m-0 mb-4 w-full" />

<form method="post" class="mx-6" use:enhance={handler}>
  <div class="sm:w-full md:w-3/4 xl:w-1/2 bg-base-200 rounded-sm">
    <div class="p-8">
      <div class="flex flex-row gap-6">
        <StartDateInput
          bind:value={startDate}
          bind:validationValue={$fromDate.value}
          errors={$fromDate.errors}
          title={capital($_("date.start_date"))}
          id="from"
          min={minStart}
          max={toDate ? toDate : maxEnd}
          required={true}
          disabled={boundsLoading}
        />
        <EndDateInput
          bind:value={toDate}
          title={capital($_("date.end_date"))}
          id="to"
          min={$fromDate.value ? $fromDate.value : minStart}
          max={maxEnd}
          disabled={boundsLoading}
        />
      </div>
      {#if boundsError}
        <p class="text-sm text-error pb-3">{capital($_("load_error"))}</p>
      {:else}
        <p class="text-sm text-base-content/70 pb-3">
          {capital($_("related_unit_end_capped"))}
        </p>
      {/if}
      <Search
        type="org-unit"
        id="related-unit"
        title={capital($_("related_unit", { values: { n: 1 } }))}
        at={startDate}
        bind:value={relatedUnit}
        bind:name={$unit.value}
        errors={$unit.errors}
        required={true}
      />
      {#if isSelfRelation}
        <p class="text-sm text-error">{capital($_("related_unit_self"))}</p>
      {/if}
    </div>
  </div>
  <div class="flex py-6 gap-4">
    <Button
      type="submit"
      title={capital(
        $_("create_item", {
          values: { item: $_("related_unit", { values: { n: 1 } }) },
        })
      )}
      disabled={isSelfRelation}
    />
    <Button
      type="button"
      title={capital($_("cancel"))}
      outline={true}
      href="{base}/organisation/{$page.params.uuid}"
    />
  </div>
  <Error />
</form>
