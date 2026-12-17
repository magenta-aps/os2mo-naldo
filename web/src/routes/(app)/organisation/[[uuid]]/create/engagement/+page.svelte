<script lang="ts">
  import { Temporal } from "temporal-polyfill"
  import { moValidityFrom } from "$lib/utils/date"
  import type { ValidityBounds } from "$lib/utils/validities"
  import { _ } from "svelte-i18n"
  import { capital } from "$lib/utils/helpers"
  import EndDateInput from "$lib/components/forms/shared/EndDateInput.svelte"
  import StartDateInput from "$lib/components/forms/shared/StartDateInput.svelte"
  import Error from "$lib/components/alerts/Error.svelte"
  import Input from "$lib/components/forms/shared/Input.svelte"
  import Select from "$lib/components/forms/shared/Select.svelte"
  import Button from "$lib/components/shared/Button.svelte"
  import { enhance } from "$app/forms"
  import { base } from "$app/paths"
  import { success, error } from "$lib/stores/alert"
  import { graphQLClient } from "$lib/http/client"
  import { CreateEngagementDocument } from "./query.generated"
  import { gql } from "graphql-request"
  import { page } from "$app/stores"
  import { date } from "$lib/stores/date"
  import type { SubmitFunction } from "./$types"
  import type { FacetValidities } from "$lib/utils/classes"
  import { filterClassesByFacetUserKey } from "$lib/utils/classes"
  import Search from "$lib/components/search/Search.svelte"
  import { form, field } from "svelte-forms"
  import { required } from "svelte-forms/validators"
  import Skeleton from "$lib/components/forms/shared/Skeleton.svelte"
  import { createQuery } from "$lib/http/query"
  import { getClasses } from "$lib/http/getClasses"
  import { getValidities } from "$lib/http/getValidities"
  import { env } from "$lib/env"
  import ExplicitManagerSelect from "$lib/components/forms/shared/ExplicitManagerSelect.svelte"

  gql`
    mutation CreateEngagement($input: EngagementCreateInput!, $date: DateTime!) {
      engagement_create(input: $input) {
        current(at: $date) {
          person_response {
            uuid
            current(at: $date) {
              name
            }
          }
        }
      }
    }
  `

  let startDate: Temporal.ZonedDateTime | null | undefined = moValidityFrom($date)
  let toDate: Temporal.ZonedDateTime | null | undefined

  // Datepicker bounds for the org unit. See the employee edit engagement form
  // for the query pattern and its trade-offs.
  const validities = createQuery<ValidityBounds>({ from: null, to: null })
  $: if ($page.params.uuid) {
    const orgUnitUuid = $page.params.uuid
    validities.run((signal) => getValidities(orgUnitUuid, signal))
  } else {
    validities.run(async () => ({ from: null, to: null }))
  }

  const fromDate = field<Temporal.ZonedDateTime | null | undefined>("from", undefined, [
    required(),
  ])
  const employee = field("employee", "", [required()])
  const jobFunction = field("job_function", "", [required()])
  const engagementType = field("engagement_type", "", [required()])
  const svelteForm = form(fromDate, employee, jobFunction, engagementType)

  const handler: SubmitFunction =
    () =>
    async ({ result }) => {
      // Await the validation, before we continue
      await svelteForm.validate()
      if (!$svelteForm.valid) return
      if (result.type !== "success" || !result.data) return
      try {
        const mutation = await graphQLClient().request(CreateEngagementDocument, {
          input: result.data,
          date: result.data.validity.from,
        })
        $success = {
          message: capital(
            $_("success_create_item", {
              values: {
                item: $_("engagement", { values: { n: 0 } }),
                name: mutation.engagement_create.current?.person_response?.current
                  ?.name,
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

  const facets = createQuery<FacetValidities[]>()
  // Only fetch when a start date is set: getClasses rejects a null date, and
  // the facet selects are disabled without one anyway.
  $: if (startDate) {
    const at = startDate
    facets.run((signal) =>
      getClasses(
        {
          currentDate: at,
          orgUuid: $page.params.uuid,
          facetUserKeys: [
            "engagement_type",
            "engagement_job_function",
            "primary_type",
            ...(env.PUBLIC_SHOW_ENGAGEMENT_TITLE ? ["title"] : []),
          ],
        },
        signal
      )
    )
  }

  let explicitManagerIncomplete = false
</script>

<title
  >{capital(
    $_("create_item", {
      values: { item: $_("engagement", { values: { n: 1 } }) },
    })
  )} | OS2mo</title
>

<div class="flex align-center px-6 pt-6 pb-4">
  <h3 class="flex-1">
    {capital(
      $_("create_item", {
        values: { item: $_("engagement", { values: { n: 1 } }) },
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
          min={$validities.data?.from}
          max={toDate ? toDate : $validities.data?.to}
          required={true}
        />
        <EndDateInput
          bind:value={toDate}
          title={capital($_("date.end_date"))}
          id="to"
          min={$fromDate.value ? $fromDate.value : $validities.data?.from}
          max={$validities.data?.to}
        />
      </div>
      <Search
        type="employee"
        at={startDate}
        bind:name={$employee.value}
        errors={$employee.errors}
        on:clear={() => ($employee.value = "")}
        required={true}
      />
      {#if $facets.loading && !$facets.data}
        <div class="flex flex-row gap-6">
          <Skeleton extra_classes="basis-1/2" />
          <Skeleton extra_classes="basis-1/2" />
        </div>
        <div class="flex flex-row gap-6">
          <Skeleton extra_classes="basis-1/2" />
          <Skeleton extra_classes="basis-1/2" />
        </div>
      {/if}
      {#if $facets.error}
        <p class="text-sm text-error">
          {capital($_($facets.data ? "load_error_options" : "load_error"))}
        </p>
      {/if}
      {#if $facets.data}
        <div class="flex flex-row gap-6">
          <Input title="ID" id="user-key" extra_classes="basis-1/2" />
          <Select
            title={env.PUBLIC_SHOW_EXTENSION_1
              ? capital($_("job_code"))
              : capital($_("job_function", { values: { n: 1 } }))}
            id="job-function"
            bind:name={$jobFunction.value}
            errors={$jobFunction.errors}
            iterable={filterClassesByFacetUserKey(
              $facets.data,
              "engagement_job_function"
            )}
            disabled={!startDate || $facets.error}
            required={true}
            extra_classes="basis-1/2"
          />
        </div>
        {#if env.PUBLIC_SHOW_ENGAGEMENT_TITLE}
          <div class="flex flex-row gap-6">
            <Select
              title={capital($_("job_title"))}
              id="title"
              iterable={filterClassesByFacetUserKey($facets.data, "title")}
              disabled={!startDate || $facets.error}
              extra_classes="basis-full"
              isClearable={true}
            />
          </div>
        {/if}
        {#if env.PUBLIC_SHOW_EXTENSION_1 || env.PUBLIC_SHOW_EXTENSION_4}
          <div class="flex flex-row gap-6">
            {#if env.PUBLIC_SHOW_EXTENSION_1}
              <Input
                title={capital($_("job_function", { values: { n: 1 } }))}
                id="extension-1"
                extra_classes="basis-1/2"
              />
            {/if}
            {#if env.PUBLIC_SHOW_EXTENSION_4}
              <Input
                title={capital($_("department_code"))}
                id="extension-4"
                extra_classes="basis-1/2"
              />
            {/if}
          </div>
        {/if}
        <div class="flex flex-row gap-6">
          <Select
            title={capital($_("engagement_type"))}
            id="engagement-type"
            bind:name={$engagementType.value}
            errors={$engagementType.errors}
            iterable={filterClassesByFacetUserKey($facets.data, "engagement_type")}
            disabled={!startDate || $facets.error}
            required={true}
            extra_classes="basis-1/2"
          />
          <Select
            title={capital($_("primary"))}
            id="primary"
            iterable={filterClassesByFacetUserKey($facets.data, "primary_type")}
            disabled={!startDate || $facets.error}
            extra_classes="basis-1/2"
            isClearable={true}
          />
        </div>
      {/if}
      <ExplicitManagerSelect
        at={startDate}
        bind:incomplete={explicitManagerIncomplete}
      />
    </div>
  </div>
  <div class="flex py-6 gap-4">
    <Button
      type="submit"
      title={capital(
        $_("create_item", {
          values: { item: $_("engagement", { values: { n: 1 } }) },
        })
      )}
      disabled={explicitManagerIncomplete}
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
