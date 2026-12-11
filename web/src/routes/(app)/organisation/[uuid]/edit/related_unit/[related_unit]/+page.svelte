<script lang="ts">
  import { isLaterEnd, earlierEnd, getMinMaxValidities } from "$lib/utils/validities"
  import { Temporal } from "temporal-polyfill"
  import { firstValidDay, lastValidDay, sameDate } from "$lib/utils/date"
  import { _ } from "svelte-i18n"
  import { capital } from "$lib/utils/helpers"
  import EndDateInput from "$lib/components/forms/shared/EndDateInput.svelte"
  import StartDateInput from "$lib/components/forms/shared/StartDateInput.svelte"
  import Error from "$lib/components/alerts/Error.svelte"
  import Button from "$lib/components/shared/Button.svelte"
  import { enhance } from "$app/forms"
  import type { SubmitFunction } from "./$types"
  import { base } from "$app/paths"
  import { success, error } from "$lib/stores/alert"
  import { graphQLClient } from "$lib/http/client"
  import { RelatedUnitDocument, UpdateRelatedUnitDocument } from "./query.generated"
  import { gql } from "graphql-request"
  import { page } from "$app/stores"
  import { date } from "$lib/stores/date"
  import { form, field } from "svelte-forms"
  import { required } from "svelte-forms/validators"
  import Skeleton from "$lib/components/forms/shared/Skeleton.svelte"
  import { findClosestValidity } from "$lib/utils/validities"

  gql`
    query RelatedUnit($uuid: [UUID!], $fromDate: DateTime, $toDate: DateTime) {
      related_units(filter: { uuids: $uuid, from_date: $fromDate, to_date: $toDate }) {
        objects {
          validities {
            uuid
            validity {
              from
              to
            }
            org_units(filter: { from_date: null, to_date: null }) {
              uuid
              name
              validity {
                from
                to
              }
            }
          }
        }
      }
    }

    mutation UpdateRelatedUnit($input: RelatedUnitUpdateInput!, $date: DateTime!) {
      related_unit_update(input: $input) {
        current(at: $date) {
          org_units {
            uuid
            name
          }
        }
      }
    }
  `

  let startDate: Temporal.ZonedDateTime | null | undefined
  let toDate: Temporal.ZonedDateTime | null | undefined

  const fromDate = field<Temporal.ZonedDateTime | null | undefined>("from", undefined, [
    required(),
  ])
  const svelteForm = form(fromDate)

  let relatedName = ""

  const handler: SubmitFunction =
    () =>
    async ({ result }) => {
      await svelteForm.validate()
      if ($svelteForm.valid) {
        if (result.type === "success" && result.data) {
          try {
            await graphQLClient().request(UpdateRelatedUnitDocument, {
              input: result.data,
              date: result.data.validity.from,
            })
            $success = {
              message: capital(
                $_("success_edit_item", {
                  values: {
                    item: $_("related_unit", { values: { n: 0 } }),
                    name: relatedName,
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

  // Created in the script (not inline in the {#await} tag) so the result can
  // be captured below without a side effect in the template.
  const relatedPromise = graphQLClient().request(RelatedUnitDocument, {
    uuid: $page.params.related_unit,
    fromDate: $page.url.searchParams.get("from"),
    toDate: $page.url.searchParams.get("to"),
  })

  let initial:
    | { from: Temporal.ZonedDateTime; to: Temporal.ZonedDateTime | null | undefined }
    | undefined
  let maxEnd: Temporal.ZonedDateTime | null | undefined

  relatedPromise.then(
    (data) => {
      const relation = data.related_units.objects[0].validities[0]
      initial = { from: relation.validity.from, to: relation.validity.to }
      startDate = relation.validity.from
      toDate = relation.validity.to

      // `org_units` is queried unbounded, so it holds every temporal slice of
      // both units. Group by uuid to get each unit's own bounds, then cap the
      // relation by whichever ends first — it can outlive neither.
      const origin = relation.org_units.filter((u) => u.uuid === $page.params.uuid)
      const related = relation.org_units.filter((u) => u.uuid !== $page.params.uuid)
      maxEnd = earlierEnd(
        getMinMaxValidities(origin).to,
        getMinMaxValidities(related).to
      )
      relatedName = findClosestValidity(related, $date)?.name ?? ""
    },
    // A failed load renders the {:catch} branch; this handler only prevents
    // an unhandled rejection from this second promise chain.
    () => {}
  )

  // Only the dates are editable here — `RelatedUnitUpdateInput` carries no
  // org unit fields, so the counterpart can't be changed by an update.
  // Moving the start is a real edit; shortening the end is a termination and
  // belongs in the terminate form, which is what `edit_tooltip` says.
  let hasChanges = false
  $: if (initial) {
    hasChanges =
      !sameDate($fromDate.value, initial.from) || isLaterEnd(toDate, initial.to)
  }
</script>

<title
  >{capital(
    $_("edit_item", {
      values: { item: $_("related_unit", { values: { n: 1 } }) },
    })
  )} | OS2mo</title
>

<div class="flex align-center px-6 pt-6 pb-4">
  <h3 class="flex-1">
    {capital(
      $_("edit_item", {
        values: { item: $_("related_unit", { values: { n: 1 } }) },
      })
    )}
  </h3>
</div>

<div class="divider p-0 m-0 mb-4 w-full" />

{#await relatedPromise}
  <div class="mx-6">
    <div class="sm:w-full md:w-3/4 xl:w-1/2 bg-base-200 rounded-sm">
      <div class="p-8">
        <div class="flex flex-row gap-6">
          <Skeleton extra_classes="basis-1/2" />
          <Skeleton extra_classes="basis-1/2" />
        </div>
        <Skeleton />
      </div>
    </div>
  </div>
{:then data}
  {@const relation = data.related_units.objects[0].validities[0]}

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
            min={getMinMaxValidities(relation.org_units).from}
            max={toDate ? toDate : maxEnd}
            required={true}
          />
          <EndDateInput
            bind:value={toDate}
            startValue={relation.validity.to}
            title={capital($_("date.end_date"))}
            id="to"
            min={$fromDate.value ? $fromDate.value : relation.validity.from}
            max={maxEnd}
          />
        </div>
        <p class="text-sm text-base-content/70 pb-3">
          {capital($_("related_unit_end_capped"))}
        </p>
        <div class="pb-3">
          <div class="form-control w-full pb-1 text-base-content">
            <label for="related-unit" class="text-sm pb-1"
              >{capital($_("related_unit", { values: { n: 1 } }))}</label
            >
            <input
              id="related-unit"
              type="text"
              value={relatedName}
              disabled
              class="input input-bordered input-sm rounded text-base text-base-content font-normal w-full focus:outline-0 bg-base-100 border-base-300"
            />
          </div>
          <span class="text-xs text-base-content/70"
            >{capital($_("related_unit_locked"))}</span
          >
        </div>
      </div>
    </div>
    <div class="flex py-6 gap-4">
      <Button
        type="submit"
        title={capital(
          $_("edit_item", {
            values: { item: $_("related_unit", { values: { n: 1 } }) },
          })
        )}
        disabled={!hasChanges}
        info={hasChanges ? undefined : $_("edit_tooltip")}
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
{:catch}
  <div class="mx-6">
    <p class="text-sm text-error">{capital($_("load_error"))}</p>
  </div>
{/await}
