<script lang="ts">
  import { Temporal } from "temporal-polyfill"
  import { lastValidDay, moValidityTo } from "$lib/utils/date"
  import { _ } from "svelte-i18n"
  import { capital } from "$lib/utils/helpers"
  import EndDateInput from "$lib/components/forms/shared/EndDateInput.svelte"
  import Button from "$lib/components/shared/Button.svelte"
  import Error from "$lib/components/alerts/Error.svelte"
  import { enhance } from "$app/forms"
  import type { SubmitFunction } from "./$types"
  import { base } from "$app/paths"
  import { success, error } from "$lib/stores/alert"
  import { graphQLClient } from "$lib/http/client"
  import { RelatedUnitDocument, TerminateRelatedUnitDocument } from "./query.generated"
  import { gql } from "graphql-request"
  import { page } from "$app/stores"
  import { date } from "$lib/stores/date"
  import { form, field } from "svelte-forms"
  import { required } from "svelte-forms/validators"
  import Skeleton from "$lib/components/forms/shared/Skeleton.svelte"
  import {
    earlierEnd,
    findClosestValidity,
    getMinMaxValidities,
  } from "$lib/utils/validities"

  const toDate = field<Temporal.ZonedDateTime | null | undefined>("to", undefined, [
    required(),
  ])
  const svelteForm = form(toDate)

  gql`
    query RelatedUnit($uuid: [UUID!]) {
      related_units(filter: { uuids: $uuid, from_date: null, to_date: null }) {
        objects {
          validities {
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

    mutation TerminateRelatedUnit(
      $input: RelatedUnitTerminateInput!
      $date: DateTime!
    ) {
      related_unit_terminate(input: $input) {
        current(at: $date) {
          org_units {
            uuid
            name
          }
        }
      }
    }
  `

  let relatedName = ""

  const handler: SubmitFunction =
    () =>
    async ({ result }) => {
      // Await the validation, before we continue
      await svelteForm.validate()
      if ($svelteForm.valid) {
        if (result.type === "success" && result.data) {
          try {
            await graphQLClient().request(TerminateRelatedUnitDocument, {
              input: result.data,
              date: lastValidDay($toDate.value)!,
            })

            $success = {
              message: capital(
                $_("success_terminate_item", {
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

  const relatedPromise = graphQLClient().request(RelatedUnitDocument, {
    uuid: $page.params.related_unit,
  })

  relatedPromise.then(
    (data) => {
      const relation = data.related_units.objects[0].validities[0]
      const related = relation.org_units.filter((u) => u.uuid !== $page.params.uuid)
      relatedName = findClosestValidity(related, $date)?.name ?? ""
    },
    () => {}
  )
</script>

<title
  >{capital(
    $_("terminate_item", {
      values: { item: $_("related_unit", { values: { n: 1 } }) },
    })
  )} | OS2mo</title
>

<div class="flex align-center px-6 pt-6 pb-4">
  <h3 class="flex-1">
    {capital(
      $_("terminate_item", {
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
        <Skeleton />
      </div>
    </div>
  </div>
{:then data}
  {@const relation = data.related_units.objects[0].validities[0]}
  {@const origin = relation.org_units.filter((u) => u.uuid === $page.params.uuid)}
  {@const related = relation.org_units.filter((u) => u.uuid !== $page.params.uuid)}

  <form method="post" class="mx-6" use:enhance={handler}>
    <div class="sm:w-full md:w-3/4 xl:w-1/2 bg-base-200 rounded-sm">
      <div class="p-8">
        <EndDateInput
          startValue={moValidityTo($date)}
          bind:value={$toDate.value}
          errors={$toDate.errors}
          title={capital($_("date.end_date"))}
          id="to"
          min={relation.validity.from}
          max={earlierEnd(
            getMinMaxValidities(origin).to,
            getMinMaxValidities(related).to
          )}
          required={true}
        />
      </div>
    </div>
    <div class="flex py-6 gap-4">
      <Button
        type="submit"
        title={capital(
          $_("terminate_item", {
            values: { item: $_("related_unit", { values: { n: 1 } }) },
          })
        )}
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
{/await}
