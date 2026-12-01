<script lang="ts">
  import { env } from "$lib/env"
  import type {
    AddressDetailsFragment,
    EmployeeSearchQuery,
    OrgUnitSearchQuery,
  } from "./query.generated"
  type Employee = EmployeeSearchQuery["employees"]["objects"][0]["validities"][0]
  type OrgUnit = OrgUnitSearchQuery["org_units"]["objects"][0]["validities"][0]
  import AddressTemplate from "$lib/components/search/AddressTemplate.svelte"
  import LocationTemplate from "$lib/components/search/LocationTemplate.svelte"
  import { isUUID } from "$lib/utils/helpers"
  import { findClosestValidity, findClosestValidityWithin } from "$lib/utils/validities"
  import { Temporal } from "temporal-polyfill"

  type Engagement = NonNullable<
    Employee["engagements_response"]
  >["objects"][0]["validities"][0]

  type SearchItem = Employee | OrgUnit
  export let item: SearchItem
  export let type: string
  export let date: Temporal.PlainDate

  /**
   * Type guard to check if a given object is of type LazyEmployee or LazyOrgUnit.
   * @param obj The object to check.
   * @returns true if the object has the 'addresses' property, false otherwise.
   */
  const isEmployee = (obj: SearchItem, type: string): obj is Employee => {
    return type === "employee"
  }
  const isOrgUnit = (obj: SearchItem, type: string): obj is OrgUnit => {
    return type === "org-unit"
  }

  // An all-time search returns relations that have ended, for which MO has no
  // current state, so each is resolved to the state closest to the search date.
  const closestValidities = <T>(
    response: { objects: { validities: T[] }[] } | null | undefined,
    date: Temporal.PlainDate
  ): T[] =>
    (response?.objects ?? []).flatMap((object) => {
      const validity = findClosestValidity(object.validities, date)
      return validity ? [validity] : []
    })

  // A referenced object resolves within the referencing row's own validity, so
  // it can't show a name the object only carried outside it.
  // validities(start: null, end: null) returns every registration the class
  // has, so a type referenced by an address always resolves to a name.
  const addressTypeName = (address: AddressDetailsFragment, date: Temporal.PlainDate) =>
    findClosestValidityWithin(
      address.address_type_response.validities,
      address.validity,
      date
    )!.name

  const engagementOrgUnit = (engagement: Engagement, date: Temporal.PlainDate) =>
    findClosestValidityWithin(
      engagement.org_unit_response.validities,
      engagement.validity,
      date
    ) ?? undefined

  const returnCPR = (obj: SearchItem): string => {
    if ("cpr_number" in obj && obj.cpr_number) {
      return `(${obj.cpr_number.trim().slice(0, 6)})`
    }
    return ""
  }
</script>

<div class="flex items-center cursor-pointer text-ellipsis">
  <div class="text-ellipsis">
    <div class="inline-block text-base-content">
      {item.name}
      {#if type === "employee" && env.PUBLIC_SHOW_EMPLOYEE_BIRTHDAY_IN_SEARCH}{returnCPR(
          item
        )}{/if}
    </div>
    {#if isEmployee(item, type) && env.PUBLIC_ENABLE_RSD_SEARCH}
      <!-- Show employee engagement locations (RSD behaviour)-->
      {#each closestValidities(item.engagements_response, date) as engagement}
        <LocationTemplate
          orgUnit={engagementOrgUnit(engagement, date)}
          includeUnit={true}
        />
      {/each}
    {:else if isOrgUnit(item, type)}
      <!-- Show org_unit locations (General behaviour) -->
      <LocationTemplate orgUnit={item} includeUnit={false} />
    {/if}

    {#if !env.PUBLIC_ENABLE_RSD_SEARCH}
      {#if isEmployee(item, type)}
        <!-- Show employee itusers (Non-RSD behaviour) -->
        {#each closestValidities(item.itusers_response, date) as ituser}
          {#if !isUUID(ituser.user_key)}
            <div class="text-sm text-primary">
              <span>{ituser.user_key}</span>
            </div>
          {/if}
        {/each}
      {/if}
      <!-- Show addresses (Non-RSD behaviour) -->
      {#each closestValidities(item.addresses_response, date) as address}
        <AddressTemplate {address} type={addressTypeName(address, date)} />
      {/each}
    {/if}
  </div>
</div>
