<script lang="ts">
  import { _ } from "svelte-i18n"
  import { capital, upperCase } from "$lib/utils/helpers"
  import { page } from "$app/stores"
  import HeadTitle from "$lib/components/shared/HeadTitle.svelte"
  import CopyToClipboard from "$lib/components/shared/Clipboard.svelte"
  import TenseTabs from "$lib/components/shared/TenseTabs.svelte"
  import Button from "$lib/components/shared/Button.svelte"
  import { ItTab, OrgTab, activeItTab, activeOrgTab } from "$lib/stores/tab"
  import { base } from "$app/paths"
  import { date } from "$lib/stores/date"
  import { gql } from "graphql-request"
  import { graphQLClient } from "$lib/http/client"
  import { OrgUnitDocument, type OrgUnitQuery } from "./query.generated"
  import { onMount } from "svelte"
  import TableTensesWrapper from "$lib/components/tables/TableTensesWrapper.svelte"
  import EngagementTable from "$lib/components/tables/EngagementTable.svelte"
  import OrgItUserTable from "$lib/components/tables/OrgITUserTable.svelte"
  import AddressTable from "$lib/components/tables/AddressTable.svelte"
  import AssociationTable from "$lib/components/tables/AssociationTable.svelte"
  import ManagerTable from "$lib/components/tables/ManagerTable.svelte"
  import OrgUnitTable from "$lib/components/tables/OrgUnitTable.svelte"
  import KleTable from "$lib/components/tables/KLETable.svelte"
  import OwnerTable from "$lib/components/tables/OwnerTable.svelte"
  import RoleBindingTable from "$lib/components/tables/RoleBindingTable.svelte"
  import RelatedUnitsTable from "$lib/components/tables/RelatedUnitsTable.svelte"
  import Breadcrumbs from "$lib/components/org/Breadcrumbs.svelte"
  import Tabs from "$lib/components/shared/Tabs.svelte"
  import { tenseFilter } from "$lib/utils/tenses"
  import { startOfDay } from "$lib/utils/date"
  import { Temporal } from "temporal-polyfill"
  import { env } from "$lib/env"

  const UNKNOWN_ORG_UNIT_NAME = "Ukendt"

  // Tabs
  let items = [
    { label: "unit", value: "unit", n: 1 },
    { label: "address", value: "address", n: 2 },
    { label: "engagement", value: "engagement", n: 2 },
    { label: "association", value: "association", n: 2 },
    { label: "ituser", value: "ituser", n: 2 },
    { label: "kle", value: "kle", n: 2 },
    { label: "manager", value: "manager", n: 2 },
    { label: "owner", value: "owner", n: 2 },
    { label: "related_unit", value: "related_unit", n: 2 },
  ]

  let itItems = [
    { label: "ituser", value: "ituser", n: 2 },
    { label: "rolebinding", value: "rolebinding", n: 2 },
  ]

  let uuidFromUrl = $page.params.uuid
  let activeItem = $activeOrgTab
  const tabChange = (e: CustomEvent) => ($activeOrgTab = activeItem = e.detail)

  let itActiveItem = $activeItTab
  const itTabChange = (e: CustomEvent) => {
    $activeItTab = itActiveItem = e.detail
  }

  gql`
    query OrgUnit($uuid: [UUID!]) {
      org_units(filter: { uuids: $uuid, from_date: null, to_date: null }) {
        objects {
          validities {
            name
            user_key
            uuid
            validity {
              from
              to
            }
          }
        }
      }
    }
  `

  const fetchRelevantOrg = async (uuid: string, globalDate: Temporal.PlainDate) => {
    const res = await graphQLClient().request(OrgUnitDocument, {
      uuid: uuid,
    })

    let orgUnits: OrgUnitQuery["org_units"]["objects"][0]["validities"] = []

    for (const outer of res.org_units.objects) {
      // Look for present
      orgUnits = outer.validities.filter((obj) => {
        const moment = startOfDay(globalDate)
        return (
          Temporal.ZonedDateTime.compare(obj.validity.from, moment) <= 0 &&
          (!obj.validity.to ||
            Temporal.ZonedDateTime.compare(obj.validity.to, moment) > 0)
        )
      })
      if (orgUnits.length > 0) break

      // Look for past
      orgUnits = outer.validities.filter((obj) => {
        return tenseFilter(obj, "past")
      })
      if (orgUnits.length) break

      // Look for future
      orgUnits = outer.validities.filter((obj) => {
        return tenseFilter(obj, "future")
      })
    }
    return orgUnits[0]
  }
  onMount(async () => {
    // Will show up as #Tab&MaybeOtherStuff&Ect...
    // In dev SvelteKit will add things like &state=<uuid>
    if ($page.url.hash) {
      // The replace is to solve encoding issues with the 'æ' in KLE-opmærkninger
      const firstHash = $page.url.hash.slice(1).split("&")[0].replace("%C3%A6", "æ")
      if (Object.values(OrgTab).some((v) => v === firstHash)) {
        if (firstHash === ItTab.ROLEBINDING) {
          // Since rolebinding is not an EmployeeTab, we need to make sure we go to EmployeeTab.IT
          // and also change activeItTab to rolebinding/it
          $activeOrgTab = activeItem = OrgTab.IT as OrgTab
          $activeItTab = itActiveItem = firstHash as ItTab
        } else {
          // Safe to assume the hash is an OrgTab
          $activeOrgTab = activeItem = firstHash as OrgTab
        }
      }
    }
  })

  // Prevents the #await from re-fetching when the tabs changes the hash in the URL
  $: if (uuidFromUrl !== $page.params.uuid) {
    uuidFromUrl = $page.params.uuid
  }
</script>

<HeadTitle type="organisation" />

<div class="px-12 pt-6">
  {#await fetchRelevantOrg(uuidFromUrl, $date)}
    <p>Loader organisation...</p>
  {:then orgUnit}
    <!-- Find activeItem in `items`
    Fallback "" is just to make TypeScript happy - shouldn't ever happen -->
    {@const item = items.find((item) => item.value === activeItem)?.label || ""}

    <div class="flex gap-5">
      <h1 class="pb-4">{orgUnit.name}</h1>
      <CopyToClipboard uuid={orgUnit.uuid} name={orgUnit.name} />
    </div>
    <div class="pb-4">
      <Breadcrumbs {orgUnit} link={true} />
      <p class="text-sm">{capital($_("unit_number"))}: {orgUnit.user_key}</p>
    </div>
    <Tabs {activeItem} {items} on:tabChange={tabChange} />
    <div class="flex justify-between">
      <TenseTabs disablePast={orgUnit.name === UNKNOWN_ORG_UNIT_NAME} />
      {#if activeItem === OrgTab.IT}
        <Button
          type="button"
          title={capital(
            $_("create_item", {
              values: { item: $_(itActiveItem, { values: { n: 1 } }) },
            })
          )}
          href="{base}/organisation/{$page.params.uuid}/create/{itActiveItem}"
          extraClasses="my-5"
        />
      {:else if activeItem === OrgTab.RELATED_UNIT}
        <div class="flex gap-4">
          <Button
            type="button"
            title={capital(
              $_("create_item", {
                values: { item: $_("related_unit", { values: { n: 1 } }) },
              })
            )}
            href="{base}/organisation/{$page.params.uuid}/create/related_unit"
            extraClasses="my-5"
          />
          <Button
            type="button"
            title={capital($_("manage_connections"))}
            href="{base}/connections/{$page.params.uuid}"
            outline={true}
            extraClasses="my-5"
          />
        </div>
      {:else}
        <Button
          type="button"
          title={capital(
            $_("create_item", {
              values: { item: $_(activeItem, { values: { n: 1 } }) },
            })
          )}
          href="{base}/organisation/{$page.params.uuid}/create/{activeItem}"
          extraClasses="my-5"
        />
      {/if}
    </div>
  {/await}
  {#key `${$date}${uuidFromUrl}`}
    {#if activeItem === OrgTab.ORG_UNIT}
      <TableTensesWrapper
        table={OrgUnitTable}
        headers={[
          { title: capital($_("unit", { values: { n: 1 } })), sortPath: "name" },
          {
            title: capital($_("org_unit_type")),
            sortPath: "unit_type_response.current.name",
          },
          ...(env.PUBLIC_SHOW_ORG_UNIT_LEVEL
            ? [
                {
                  title: capital($_("org_unit_level")),
                  sortPath: "unit_level_response.current.name",
                },
              ]
            : []),
          { title: capital($_("parent")) },
          ...(env.PUBLIC_SHOW_TIME_PLANNING
            ? [
                {
                  title: capital($_("time_planning")),
                  sortPath: "time_planning_response.current.name",
                },
              ]
            : []),
          { title: capital($_("date.date")), sortPath: "validity.from" },
        ]}
      />
    {:else if activeItem === OrgTab.ADDRESS}
      <TableTensesWrapper
        table={AddressTable}
        headers={[
          {
            title: capital($_("address_type")),
            sortPath: "address_type_response.current.name",
          },
          { title: capital($_("description")) },
          { title: capital($_("address", { values: { n: 1 } })), sortPath: "name" },
          // TODO: Make it possible to sort optional fields maybe? visibility and primary for example
          { title: capital($_("visibility")) },
          { title: capital($_("date.date")), sortPath: "validity.from" },
        ]}
      />
    {:else if activeItem === OrgTab.ENGAGEMENT}
      <TableTensesWrapper
        table={EngagementTable}
        headers={[
          { title: capital($_("name")), sortPath: "person_name" },
          ...(env.PUBLIC_SHOW_EXTENSION_4
            ? [{ title: capital($_("department_code")), sortPath: "extension_4" }]
            : []),
          { title: upperCase($_("id")), sortPath: "user_key" },
          ...(env.PUBLIC_SHOW_EXTENSION_1
            ? [
                {
                  title: capital($_("job_code")),
                  sortPath: "job_function_response.current.name",
                },
              ]
            : []),
          {
            title: capital($_("job_function", { values: { n: 1 } })),
            sortPath: env.PUBLIC_SHOW_EXTENSION_1
              ? "extension_1"
              : "job_function_response.current.name",
          },
          {
            title: capital($_("engagement_type")),
            sortPath: "engagement_type_response.current.name",
          },
          ...(env.PUBLIC_SHOW_ITUSER_CONNECTIONS
            ? [{ title: capital($_("ituser", { values: { n: 2 } })) }]
            : []),
          {
            title: capital($_("manager", { values: { n: 1 } })),
          },
          ...(env.PUBLIC_SHOW_PRIMARY_ENGAGEMENT
            ? [{ title: capital($_("primary")) }]
            : []),
          { title: capital($_("date.date")), sortPath: "validity.from" },
        ]}
      />
    {:else if activeItem === OrgTab.ASSOCIATION}
      <TableTensesWrapper
        table={AssociationTable}
        headers={[
          { title: capital($_("name")), sortPath: "person_name" },
          {
            title: capital($_("association_type")),
            sortPath: "association_type_response.current.name",
          },
          {
            title: capital($_("substitute")),
            sortPath: "substitute_name",
          },
          ...(env.PUBLIC_ENABLE_CONFEDERATIONS
            ? [{ title: capital($_("trade_union")) }]
            : []),
          ...(env.PUBLIC_SHOW_PRIMARY_ASSOCIATION
            ? [{ title: capital($_("primary")) }]
            : []),
          { title: capital($_("date.date")), sortPath: "validity.from" },
        ]}
      />
    {:else if activeItem === OrgTab.IT}
      <Tabs
        activeItem={itActiveItem}
        items={itItems}
        on:tabChange={itTabChange}
        extra_classes="mb-2"
      />
      {#if itActiveItem === ItTab.IT}
        <TableTensesWrapper
          table={OrgItUserTable}
          headers={[
            {
              title: capital($_("it_system")),
              sortPath: "itsystem_name",
            },
            { title: capital($_("account_name")), sortPath: "user_key" },
            { title: capital($_("external_id")), sortPath: "external_id" },
            ...(env.PUBLIC_SHOW_ITUSER_CONNECTIONS
              ? [{ title: capital($_("engagement", { values: { n: 2 } })) }]
              : []),
            { title: capital($_("primary")) },
            { title: capital($_("date.date")), sortPath: "validity.from" },
          ]}
        />
      {:else if itActiveItem === ItTab.ROLEBINDING}
        <TableTensesWrapper
          table={RoleBindingTable}
          headers={[
            {
              title: capital($_("ituser", { values: { n: 1 } })),
              sortPath: "it_user_name",
            },
            {
              title: capital($_("itsystem", { values: { n: 1 } })),
              sortPath: "itsystem_name",
            },
            {
              title: capital($_("role", { values: { n: 1 } })),
              sortPath: "role_response.current.name",
            },
            { title: capital($_("date.date")), sortPath: "validity.from" },
          ]}
        />
      {/if}
    {:else if activeItem === OrgTab.MANAGER}
      <TableTensesWrapper
        table={ManagerTable}
        headers={[
          { title: capital($_("name")), sortPath: "person_name" },
          {
            title: capital($_("engagement", { values: { n: 1 } })),
            sortPath: "engagement_state.job_function_response.current.name",
          },
          { title: capital($_("manager_responsibility")) },
          {
            title: capital($_("manager_type")),
            sortPath: "manager_type_response.current.name",
          },
          {
            title: capital($_("manager_level")),
            sortPath: "manager_level_response.current.name",
          },
          ...(env.PUBLIC_SHOW_PRIMARY_MANAGER
            ? [
                {
                  title: capital($_("primary")),
                  sortPath: "primary_response.current.name",
                },
              ]
            : []),
          { title: capital($_("date.date")), sortPath: "validity.from" },
        ]}
      />
    {:else if activeItem === OrgTab.KLE}
      <TableTensesWrapper
        table={KleTable}
        headers={[
          { title: capital($_("kle_aspect")) },
          {
            title: capital($_("kle_number")),
            sortPath: "kle_number_response.current.user_key",
          },
          { title: capital($_("date.date")), sortPath: "validity.from" },
        ]}
      />
    {:else if activeItem === OrgTab.OWNER}
      <TableTensesWrapper
        table={OwnerTable}
        headers={[
          { title: capital($_("name")), sortPath: "owner_name" },
          { title: capital($_("date.date")), sortPath: "validity.from" },
        ]}
      />
    {:else if activeItem === OrgTab.RELATED_UNIT}
      <TableTensesWrapper
        table={RelatedUnitsTable}
        headers={[
          {
            title: capital($_("related_unit", { values: { n: 1 } })),
            sortPath: "org_units[0].name",
          },
          {
            title: capital($_("root")),
            sortPath: "root.name",
          },
          { title: capital($_("date.date")), sortPath: "validity.from" },
        ]}
      />
    {/if}
  {/key}
</div>
