<script lang="ts">
  import { Temporal } from "temporal-polyfill"
  import { _ } from "svelte-i18n"
  import { byName } from "$lib/utils/sorting"
  import { capital } from "$lib/utils/helpers"
  import SvelteSelect from "svelte-select"
  import { goto } from "$app/navigation"
  import { base } from "$app/paths"
  import SearchItem from "$lib/components/search/SearchItem.svelte"
  import { date } from "$lib/stores/date"
  import { firstValidDay, sameDate } from "$lib/utils/date"
  import { updateGlobalNavigation } from "$lib/stores/navigation"
  import { gql } from "graphql-request"
  import { graphQLClient } from "$lib/http/client"
  import { findClosestValidity } from "$lib/utils/validities"
  import {
    EmployeeSearchDocument,
    OrgUnitSearchDocument,
    OrgUnitAtDocument,
    EmployeeAtDocument,
    type EmployeeSearchQuery,
    type OrgUnitSearchQuery,
  } from "./query.generated"
  import { env, searchFields } from "$lib/env"
  import InfoTooltip from "$lib/components/shared/InfoTooltip.svelte"

  gql`
    query OrgUnitSearch(
      $orgUnitFilter: OrganisationUnitFilter!
      $addressFilter: OrgUnitboundaddressfilter
      $limit: int
      $showAddresses: Boolean = true
      $showUnitType: Boolean = false
      $showUnitId: Boolean = false
    ) {
      org_units(filter: $orgUnitFilter, limit: $limit) {
        objects {
          validities {
            name
            uuid
            user_key @include(if: $showUnitId)
            ancestors {
              name
            }
            validity {
              from
              to
            }
            unit_type_response @include(if: $showUnitType) {
              validities(start: null, end: null) {
                name
                validity {
                  from
                  to
                }
              }
            }
            addresses_response(filter: $addressFilter) @include(if: $showAddresses) {
              objects {
                validities {
                  ...AddressDetails
                }
              }
            }
          }
        }
      }
    }

    query EmployeeSearch(
      $employeeFilter: EmployeeFilter!
      $addressFilter: EmployeeBoundAddressFilter
      $ituserFilter: EmployeeBoundITUserFilter
      $engagementFilter: EmployeeBoundEngagementFilter
      $limit: int
      $showAddresses: Boolean = true
      $showItusers: Boolean = true
      $showEngagements: Boolean = true
      $showEngagementId: Boolean = false
      $showUnitId: Boolean = false
      $showBirthday: Boolean = false
    ) {
      employees(filter: $employeeFilter, limit: $limit) {
        objects {
          validities {
            name
            uuid
            cpr_number @include(if: $showBirthday)
            validity {
              from
              to
            }
            itusers_response(filter: $ituserFilter) @include(if: $showItusers) {
              objects {
                validities {
                  user_key
                  validity {
                    from
                    to
                  }
                }
              }
            }
            addresses_response(filter: $addressFilter) @include(if: $showAddresses) {
              objects {
                validities {
                  ...AddressDetails
                }
              }
            }
            engagements_response(filter: $engagementFilter)
              @include(if: $showEngagements) {
              objects {
                validities {
                  user_key @include(if: $showEngagementId)
                  validity {
                    from
                    to
                  }
                  org_unit_response {
                    uuid
                    validities(start: null, end: null) {
                      name
                      user_key @include(if: $showUnitId)
                      ancestors {
                        name
                      }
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
      }
    }

    query OrgUnitAt($uuid: [UUID!], $at: DateTime) {
      result: org_units(filter: { uuids: $uuid, from_date: null, to_date: null }) {
        objects {
          current(at: $at) {
            uuid
            name
          }
        }
      }
    }

    query EmployeeAt($uuid: [UUID!], $at: DateTime) {
      result: employees(filter: { uuids: $uuid, from_date: null, to_date: null }) {
        objects {
          current(at: $at) {
            uuid
            name
          }
        }
      }
    }

    fragment AddressDetails on Address {
      validity {
        from
        to
      }
      address_type_response {
        uuid
        validities(start: null, end: null) {
          name
          validity {
            from
            to
          }
        }
      }
      resolve {
        ... on DefaultAddress {
          __typename
          value
        }
        ... on MultifieldAddress {
          __typename
          value
          value2
        }
      }
    }
  `

  type Employees = EmployeeSearchQuery["employees"]["objects"][0]["validities"]
  type OrgUnits = OrgUnitSearchQuery["org_units"]["objects"][0]["validities"]

  type SearchItems = Employees | OrgUnits
  type SearchItem = SearchItems[0]

  // { name: string; uuid: string } allows us to use `<Search>` in forms, without using validity, since it's not needed.
  export let startValue: SearchItem | { name: string; uuid: string } | undefined =
    undefined
  export let value: SearchItem | { name: string; uuid: string } | undefined =
    startValue || undefined
  export let name: string | undefined = undefined
  export let type: "employee" | "org-unit"
  export let action: "select" | "goto" = "select" // Redirect for navigation, select for forms
  export let title: string = `${type === "employee" ? "Person" : "Organisation"}`
  export let id = `${type}-uuid`
  export let required = false
  export let extra_classes = ""
  export let disabled = false
  export let errors: string[] = []
  export let info: string | undefined = undefined
  export let at: Temporal.PlainDate | Temporal.ZonedDateTime | null | undefined =
    undefined

  // Custom variable for loading/spinner, since aborting queries makes svelte-select set `loading = true`
  let spinner = false

  $: if (value?.name) {
    name = value?.name
  }

  // Clear the selection. `value` and `name` are bound, so resetting them here
  // propagates to the parent's selection and its form field.
  const clearSelection = () => {
    value = undefined
    name = ""
  }

  // Re-validate the current selection whenever the effective date changes: an
  // item valid on the previous date may not exist on the new one. Resolve it
  // as-of the new date — clear it if it's gone (so the user can't submit a
  // stale selection the backend would reject) or refresh its name if it was
  // renamed. `at === undefined` (no date binding) and `at === null` (date
  // cleared) both keep the value untouched.
  let lastRevalidatedAt = at
  const revalidateSelection = async (
    currentAt: Temporal.PlainDate | Temporal.ZonedDateTime | null | undefined
  ) => {
    if (sameDate(currentAt, lastRevalidatedAt)) return
    lastRevalidatedAt = currentAt
    if (!currentAt || !value?.uuid) return

    const uuid = value.uuid
    try {
      const document = type === "employee" ? EmployeeAtDocument : OrgUnitAtDocument
      const { result } = await graphQLClient().request(document, {
        uuid,
        at: currentAt,
      })
      const current = result.objects[0]?.current

      // Ignore stale responses if the date changed again or the selection moved.
      if (!sameDate(currentAt, lastRevalidatedAt) || value?.uuid !== uuid) return

      if (!current) {
        clearSelection()
      } else if (current.name !== value.name) {
        value = { ...value, name: current.name }
      }
    } catch (err) {
      // Keep the selection on lookup failure — the backend still validates on submit.
      console.error("Validity re-check failed:", err)
    }
  }
  $: revalidateSelection(at)

  // The day the search resolves at. A form's start date is midnight at the
  // start of a day; the global date is already a day.
  $: day = at instanceof Temporal.ZonedDateTime ? firstValidDay(at)! : at ?? $date

  // A relation resolves at today's date unless its own filter says otherwise.
  // MO reads a missing to_date as from_date plus a millisecond, an explicit
  // null as unbounded.
  type SearchInterval =
    | { from_date: Temporal.PlainDate }
    | { from_date: null; to_date: null }

  const addressFilter = (interval: SearchInterval) =>
    searchFields.addressTypes.includes("*")
      ? interval
      : { ...interval, address_type: { user_keys: searchFields.addressTypes } }

  const employeeFieldVariables = (interval: SearchInterval) => ({
    showAddresses: !!searchFields.addressTypes.length,
    showItusers: !!searchFields.itusers,
    showEngagements: !!searchFields.engagements,
    showBirthday: searchFields.birthday,
    showEngagementId: searchFields.engagementId,
    showUnitId: searchFields.unitId,
    addressFilter: addressFilter(interval),
    ituserFilter:
      searchFields.itusers === "*"
        ? interval
        : { ...interval, primary: { user_keys: [env.PUBLIC_PRIMARY_CLASS_USER_KEY] } },
    engagementFilter:
      searchFields.engagements === "*"
        ? interval
        : { ...interval, primary: { user_keys: [env.PUBLIC_PRIMARY_CLASS_USER_KEY] } },
  })

  const orgUnitFieldVariables = (interval: SearchInterval) => ({
    showAddresses: !!searchFields.addressTypes.length,
    showUnitType: searchFields.unitType,
    showUnitId: searchFields.unitId,
    addressFilter: addressFilter(interval),
  })

  const itemId = "uuid" // Used by the component to differentiate between items

  let items: SearchItems

  let abortController: AbortController
  const searchItems = async (filterText: string) => {
    if (!filterText.length) return []
    if (filterText.length < 3) return []

    // A cleared date input passes `at` as null. Don't fall back to
    // another date to search against, since a picked item might not be valid on
    // the date the user eventually chooses — require a date to be set first.
    // (`at === undefined` means no date binding at all, so `$date` is fine.)
    if (at === null) return []

    spinner = true
    if (abortController) {
      abortController.abort()
    }
    abortController = new AbortController()

    let res: EmployeeSearchQuery | OrgUnitSearchQuery

    const interval: SearchInterval =
      env.PUBLIC_SEARCH_INFINITY && action === "goto"
        ? { from_date: null, to_date: null }
        : { from_date: day }

    switch (type) {
      case "employee":
        res = await graphQLClient(abortController.signal).request(
          EmployeeSearchDocument,
          {
            employeeFilter: { ...interval, query: filterText },
            limit: 30,
            ...employeeFieldVariables(interval),
          }
        )

        if (res.employees) {
          return (items = res.employees.objects
            .map((item) => findClosestValidity(item.validities, day))
            .sort(byName))
        }

      case "org-unit":
        res = await graphQLClient(abortController.signal).request(
          OrgUnitSearchDocument,
          {
            orgUnitFilter: { ...interval, query: filterText },
            limit: 30,
            ...orgUnitFieldVariables(interval),
          }
        )

        if (res.org_units) {
          return (items = res.org_units.objects
            .map((item) => findClosestValidity(item.validities, day))
            .sort(byName))
        }
    }
    spinner = false
  }

  // The dropdown grows past the field only when its content needs the room,
  // so the field's own width is its floor.
  let fieldWidth = 0

  const floatingConfig = {
    placement: "bottom-start",
    strategy: "fixed",
  }
</script>

<div
  class="w-full {extra_classes} {action === 'select' ? 'pb-3' : ''}"
  bind:clientWidth={fieldWidth}
>
  <div class={action === "select" ? "pb-1" : ""}>
    {#if action === "select"}
      <label for="autocomplete" class="text-sm text-base-content pb-1">
        {title ? title : ""}
        {required ? "*" : ""}
        <InfoTooltip {info} label={title} id="{id}-info" />
      </label>
    {/if}
    <SvelteSelect
      --list-min-width="{fieldWidth}px"
      --font-size="1rem"
      --height="2rem"
      --loading-height="1.5rem"
      --loading-width="1.5rem"
      --spinner-height="1.5rem"
      --spinner-width="1.5rem"
      --item-padding="0.25rem 0.75rem 0.25rem 0.75rem"
      --item-height="auto"
      --item-line-height="auto"
      --clear-select-height="1.5rem"
      --clear-select-width="1.5rem"
      --value-container-padding="0rem"
      --border-radius="0.25rem"
      --padding="0 0.75rem 0 0.75rem"
      id="autocomplete"
      listAutoWidth={false}
      loadOptions={searchItems}
      {floatingConfig}
      {disabled}
      {itemId}
      hasError={errors.length ? true : false}
      loading={spinner}
      bind:value
      hideEmptyState={true}
      placeholder={type === "employee"
        ? capital($_("search_for.person"))
        : capital($_("search_for.organisation"))}
      clearFilterTextOnBlur={false}
      on:change
      on:clear
      bind:items
      on:select={() => {
        if (action === "goto" && value) {
          goto(
            `${base}/${type === "employee" ? "employee" : "organisation"}/${value.uuid}`
          )
          if (type === "org-unit") {
            updateGlobalNavigation(value.uuid)
          }
          // Removes lingering/distracting value from staying after being redirected
          value = undefined
        }
      }}
    >
      <div slot="item" let:item>
        <SearchItem {item} {type} date={day} />
      </div>

      <div slot="selection" let:selection>
        {selection.name}
      </div>
    </SvelteSelect>
  </div>
  {#if at === null}
    <span class="text-xs text-error">{capital($_("set_start_date_first"))}</span>
  {/if}
  {#each errors as error}
    {#if error === "required"}
      <span class="text-xs text-error"
        >{$_("validation.is_required", { values: { field: title } })}</span
      >
    {/if}
  {/each}
</div>

{#if action === "select" && value}
  <input hidden {id} name={id} bind:value={value.uuid} />
{/if}

<style>
  /* The dropdown is pinned to the field's width by default, which cuts the
     organisational path off. Let it take the width of its content, never
     narrower than the field and never wider than the viewport can show. */
  div :global(.svelte-select-list) {
    min-width: var(--list-min-width, 0);
    max-width: min(90vw, 40rem);
  }

  /* Items are nowrap-with-ellipsis by default, which drops whatever sits at
     the end of the line — the unit's code, most of the path. */
  div :global(.svelte-select-list .item) {
    /* svelte-select repeats its scope class to win on specificity. */
    white-space: normal !important;
    overflow-wrap: anywhere;
  }
</style>
