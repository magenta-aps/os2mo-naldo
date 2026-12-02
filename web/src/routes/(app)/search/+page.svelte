<script lang="ts">
  import { _ } from "svelte-i18n"
  import { onDestroy } from "svelte"
  import { gql } from "graphql-request"
  import { Temporal } from "temporal-polyfill"
  import { capital } from "$lib/utils/helpers"
  import { paginateQuery } from "$lib/http/pagination"
  import { error } from "$lib/stores/alert"
  import {
    sortKey,
    sortDirection,
    defaultSortKey,
    defaultSortDirection,
  } from "$lib/stores/sorting"
  import Button from "$lib/components/shared/Button.svelte"
  import DetailTable from "$lib/components/shared/DetailTable.svelte"
  import HeadTitle from "$lib/components/shared/HeadTitle.svelte"
  import Search from "$lib/components/search/Search.svelte"
  import StartDateInput from "$lib/components/forms/shared/StartDateInput.svelte"
  import EndDateInput from "$lib/components/forms/shared/EndDateInput.svelte"
  import EmployeeResults from "./EmployeeResults.svelte"
  import OrgUnitResults from "./OrgUnitResults.svelte"
  import {
    AdvancedEmployeeSearchDocument,
    AdvancedOrgUnitSearchDocument,
    type AdvancedEmployeeSearchQuery,
    type AdvancedOrgUnitSearchQuery,
  } from "./query.generated"

  // `page` is the alias paginateQuery reads the objects and cursor from.
  //
  // Employees match on their engagements, not on their own validity: MO starts
  // a person's validity at their birth date, so a period filtered on the person
  // would only ever exclude the unborn. The person's own window is opened
  // explicitly for the same reason. An org unit has a meaningful validity of
  // its own, so there the period is the unit's.
  //
  // `ancestor` selects the units having the given one as an ancestor, i.e. the
  // unit and everything below it.
  gql`
    query AdvancedEmployeeSearch(
      $query: String
      $engagement: EngagementFilter
      $boundEngagement: EmployeeBoundEngagementFilter
      $limit: int
      $cursor: Cursor
    ) {
      page: employees(
        filter: {
          from_date: null
          to_date: null
          query: $query
          engagement: $engagement
        }
        limit: $limit
        cursor: $cursor
      ) {
        objects {
          uuid
          validities {
            name
            engagements_response(filter: $boundEngagement) {
              objects {
                validities {
                  validity {
                    from
                    to
                  }
                  org_unit_response {
                    uuid
                    validities(start: null, end: null) {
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
          }
        }
        page_info {
          next_cursor
        }
      }
    }

    query AdvancedOrgUnitSearch(
      $query: String
      $from: DateTime
      $to: DateTime
      $ancestor: OrganisationUnitFilter
      $limit: int
      $cursor: Cursor
    ) {
      page: org_units(
        filter: { from_date: $from, to_date: $to, query: $query, ancestor: $ancestor }
        limit: $limit
        cursor: $cursor
      ) {
        objects {
          uuid
          validities {
            name
            validity {
              from
              to
            }
            parent {
              uuid
              name
            }
          }
        }
        page_info {
          next_cursor
        }
      }
    }
  `

  type Employee = AdvancedEmployeeSearchQuery["page"]["objects"][0]
  type OrgUnit = AdvancedOrgUnitSearchQuery["page"]["objects"][0]

  // MO pages are unordered, so a half-loaded table would reshuffle under the
  // reader. Nothing is rendered until every page has arrived and been sorted.
  const PAGE_SIZE = 100

  let type: "employee" | "org-unit" = "employee"
  let query = ""
  let from: Temporal.ZonedDateTime | null | undefined = undefined
  let to: Temporal.ZonedDateTime | null | undefined = undefined
  let unit: { uuid: string; name: string } | undefined = undefined

  let employees: Employee[] = []
  let orgUnits: OrgUnit[] = []
  let searched = false
  let loading = false
  let pagesLoaded = 0
  let controller: AbortController | undefined

  // An unfiltered search would walk the whole organisation, so at least one
  // filter is required before it can be submitted.
  $: filtered = !!query.trim() || !!from || !!to || !!unit

  const orgUnitScope = () => (unit ? { uuids: [unit.uuid] } : undefined)

  // An empty EngagementFilter matches nothing, so the filter is left out
  // entirely unless a period or a unit narrows it.
  const engagementFilter = () => {
    const scope = orgUnitScope()
    if (!from && !to && !scope) return undefined
    return {
      ...(from && { from_date: from }),
      ...(to && { to_date: to }),
      ...(scope && { org_unit: { ancestor: scope } }),
    }
  }

  const search = async () => {
    if (!filtered) return

    controller?.abort()
    controller = new AbortController()
    const signal = controller.signal

    loading = true
    searched = true
    pagesLoaded = 0
    employees = []
    orgUnits = []

    try {
      const text = query.trim() || undefined
      const onProgress = (count: number) => (pagesLoaded = count)

      if (type === "employee") {
        const result = await paginateQuery(
          AdvancedEmployeeSearchDocument,
          {
            query: text,
            engagement: engagementFilter(),
            boundEngagement: engagementFilter(),
          },
          PAGE_SIZE,
          onProgress,
          signal
        )
        if (!signal.aborted) employees = result
      } else {
        const scope = orgUnitScope()
        const result = await paginateQuery(
          AdvancedOrgUnitSearchDocument,
          { query: text, from, to, ancestor: scope && { ancestor: scope } },
          PAGE_SIZE,
          onProgress,
          signal
        )
        if (!signal.aborted) orgUnits = result
      }
    } catch (err) {
      if (!signal.aborted) {
        $error = { message: err }
        searched = false
      }
    } finally {
      if (!signal.aborted) loading = false
    }
  }

  // The sort store is shared by every table and carries over from the last
  // page, so it is set here and reset on the way out, as the reports page does.
  $sortKey = "name"
  $sortDirection = 1
  onDestroy(() => {
    controller?.abort()
    $sortKey = defaultSortKey
    $sortDirection = defaultSortDirection
  })
</script>

<HeadTitle type="search" />

<div class="flex px-12 pt-6">
  <main class="flex-1">
    <h1 class="pb-4">{capital($_("advanced_search"))}</h1>

    <form
      class="flex flex-wrap items-start gap-4 pb-6"
      on:submit|preventDefault={search}
    >
      <div class="w-48">
        <label for="search-type" class="text-sm text-base-content pb-1"
          >{capital($_("search_in"))}</label
        >
        <select
          id="search-type"
          bind:value={type}
          class="select select-bordered w-full h-8 min-h-8 text-base font-normal"
        >
          <option value="employee">{capital($_("person"))}</option>
          <option value="org-unit">{capital($_("organisation"))}</option>
        </select>
      </div>

      <div class="w-64">
        <label for="search-query" class="text-sm text-base-content pb-1"
          >{capital($_("name"))}</label
        >
        <input
          id="search-query"
          type="text"
          bind:value={query}
          class="input input-bordered w-full h-8 text-base font-normal"
        />
      </div>

      <div class="w-48">
        <StartDateInput
          id="search-from"
          title={capital($_("date.start_date"))}
          bind:value={from}
        />
      </div>

      <div class="w-48">
        <EndDateInput
          id="search-to"
          title={capital($_("date.end_date"))}
          bind:value={to}
          min={from}
        />
      </div>

      <div class="w-72">
        <Search
          id="search-unit"
          action="select"
          type="org-unit"
          title={capital($_("organisation_unit"))}
          bind:value={unit}
          on:clear={() => (unit = undefined)}
        />
      </div>

      <div class="pt-6">
        <Button
          type="submit"
          title={capital($_("search"))}
          disabled={!filtered || loading}
          spinner={loading}
        />
      </div>
    </form>

    {#if loading}
      <p class="text-sm text-base-content/80 pb-4">
        {capital($_("loading"))} ({pagesLoaded})
      </p>
    {:else if searched}
      {#if type === "employee"}
        <DetailTable
          headers={[
            { title: capital($_("name")), sortPath: "name" },
            { title: capital($_("organisation_unit")) },
            { title: capital($_("date.date")) },
          ]}
        >
          <EmployeeResults rows={employees} />
        </DetailTable>
      {:else}
        <DetailTable
          headers={[
            { title: capital($_("name")), sortPath: "name" },
            { title: capital($_("parent")) },
            { title: capital($_("date.date")) },
          ]}
        >
          <OrgUnitResults rows={orgUnits} />
        </DetailTable>
      {/if}
    {/if}
  </main>
</div>
