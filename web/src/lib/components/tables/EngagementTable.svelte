<script lang="ts">
  import { _ } from "svelte-i18n"
  import { capital } from "$lib/utils/helpers"
  import ValidityTableCell from "$lib/components/shared/ValidityTableCell.svelte"
  import { base } from "$app/paths"
  import { graphQLClient } from "$lib/http/client"
  import { gql } from "graphql-request"
  import { page } from "$app/stores"
  import {
    EngagementsDocument,
    OrgUnitManagersDocument,
    type EngagementsQuery,
  } from "./query.generated"
  import { date } from "$lib/stores/date"
  import {
    clampDateToValidity,
    filterValiditiesInRange,
    findClosestValidityWithin,
    findValidityAt,
  } from "$lib/utils/validities"
  import NameWithHistory from "$lib/components/shared/NameWithHistory.svelte"
  import { tenseFilter, tenseToValidity } from "$lib/utils/tenses"
  import { sortDirection, sortKey } from "$lib/stores/sorting"
  import { sortData } from "$lib/utils/sorting"
  import Icon from "@iconify/svelte"
  import editSquareOutlineRounded from "@iconify/icons-material-symbols/edit-square-outline-rounded"
  import cancelOutlineRounded from "@iconify/icons-material-symbols/cancel-outline-rounded"
  import historyRounded from "@iconify/icons-material-symbols/history-rounded"
  import personCheckOutlineRounded from "@iconify/icons-material-symbols/person-check-outline-rounded"
  import { formatQueryDates } from "$lib/utils/validities"
  import { updateGlobalNavigation } from "$lib/stores/navigation"
  import { env } from "$lib/env"

  type Engagement = EngagementsQuery["engagements"]["objects"][0]["validities"][0]
  type Manager = NonNullable<Engagement["managers"]>[0]

  export let tense: Tense

  const uuid = $page.params.uuid
  const isOrg = $page.url.pathname?.startsWith("/organisation")

  // `referencedUnits` selects the rows' org units by the same filter rather than
  // by uuid, so their names resolve in this one request instead of needing the
  // engagement response first. Its dates must be unbounded: rows reference units
  // that no longer exist, and `validities` can't widen a filtered-out unit.
  // `managers` without a filter only finds the managers of today, so it gets the
  // tense's dates. Their names come from `validities`, as a past manager's
  // employee can have no `current`. `managers` ignores `explicit_manager`.
  // MO looks up `Engagement.managers` once per engagement, which times out for
  // a big unit, so the unit page skips it and asks the unit once through
  // `OrgUnitManagers`. Its unit filter is unbounded like the one
  // `Engagement.managers` uses, or a unit not active today has no managers.
  // TODO: When https://redmine.magenta.dk/issues/62968 is fixed, add date-filters to classes
  gql`
    query Engagements(
      $showTitle: Boolean!
      $employee: EmployeeFilter
      $org_unit: OrganisationUnitFilter
      $fromDate: DateTime
      $toDate: DateTime
      $inherit: Boolean = true
      $isOrg: Boolean = false
    ) {
      engagements(
        filter: {
          employee: $employee
          org_unit: $org_unit
          from_date: $fromDate
          to_date: $toDate
        }
      ) {
        objects {
          validities {
            uuid
            user_key
            org_unit_uuid
            person_response {
              uuid
              validities(start: null, end: null) {
                name
                validity {
                  from
                  to
                }
              }
            }
            job_function_response {
              uuid
              current(at: $fromDate) {
                name
                user_key
              }
            }
            extension_1
            extension_4
            title @include(if: $showTitle) {
              uuid
              current(at: $fromDate) {
                name
              }
            }
            engagement_type_response {
              uuid
              current(at: $fromDate) {
                name
              }
            }
            itusers(filter: { from_date: $fromDate, to_date: $toDate }) {
              validities {
                user_key
                uuid
                itsystem_response {
                  uuid
                  validities(start: null, end: null) {
                    name
                    validity {
                      from
                      to
                    }
                  }
                }
                validity {
                  from
                  to
                }
              }
            }
            org_unit_response @skip(if: $isOrg) {
              uuid
            }
            managers(
              filter: { from_date: $fromDate, to_date: $toDate }
              inherit: $inherit
              exclude_self: true
            ) @skip(if: $isOrg) {
              uuid
              person_response {
                uuid
                validities(start: null, end: null) {
                  name
                  validity {
                    from
                    to
                  }
                }
              }
              validity {
                from
                to
              }
            }
            explicit_manager {
              validities(start: null, end: null) {
                uuid
                person_response {
                  uuid
                  validities(start: null, end: null) {
                    name
                    validity {
                      from
                      to
                    }
                  }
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
                validity {
                  from
                  to
                }
              }
            }
            validity {
              from
              to
            }
            primary_response {
              uuid
              current(at: $fromDate) {
                name
              }
            }
          }
        }
      }
      referencedUnits: org_units(
        filter: {
          from_date: null
          to_date: null
          engagement: { employee: $employee, from_date: $fromDate, to_date: $toDate }
        }
      ) @skip(if: $isOrg) {
        objects {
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

    query OrgUnitManagers(
      $org_unit: [UUID!]
      $exclude: EmployeeFilter
      $fromDate: DateTime
      $toDate: DateTime
      $inherit: Boolean = true
    ) {
      managers(
        filter: {
          org_unit: { uuids: $org_unit, from_date: null, to_date: null }
          exclude: $exclude
          from_date: $fromDate
          to_date: $toDate
        }
        inherit: $inherit
      ) {
        objects {
          validities {
            uuid
            person_response {
              uuid
              validities(start: null, end: null) {
                name
                validity {
                  from
                  to
                }
              }
            }
            validity {
              from
              to
            }
          }
        }
      }
    }
  `

  // `managers` returns every validity of each manager in the tense, also
  // outside the engagement's own. Deduplicated on the manager uuid, as one
  // person can be several managers, keeping the validity closest to the
  // selected date like NameWithHistory does. MO decides inheritance for the
  // whole tense, so inherited managers are missing where the unit has its own
  // manager in only part of it.
  const managersDuringEngagement = (
    allManagers: Manager[],
    validity: Engagement["validity"]
  ) => {
    const managers = filterValiditiesInRange(allManagers, validity)
    const uuids = [...new Set(managers.map((manager) => manager.uuid))]
    return uuids.map(
      (uuid) =>
        findClosestValidityWithin(
          managers.filter((manager) => manager.uuid === uuid),
          validity,
          $date
        )!
    )
  }

  // Also takes the explicit manager, so its query selects the same fields.
  const managerName = (manager: Manager) =>
    findClosestValidityWithin(
      manager.person_response?.validities,
      manager.validity,
      $date
    )?.name

  // The unit's managers, leaving out the person `exclude` if given
  const fetchUnitManagers = async (exclude?: string) => {
    const res = await graphQLClient().request(OrgUnitManagersDocument, {
      org_unit: [uuid],
      exclude: exclude ? { uuids: [exclude] } : undefined,
      inherit: env.PUBLIC_INHERIT_MANAGER,
      ...tenseToValidity(tense, $date),
    })
    return res.managers.objects.flatMap((outer) => outer.validities)
  }

  $: dataPromise = Promise.all([
    graphQLClient().request(EngagementsDocument, {
      showTitle: env.PUBLIC_SHOW_ENGAGEMENT_TITLE,
      // The filter for the other page is left out, as a unit filter without
      // uuids matches every unit.
      org_unit: isOrg ? { uuids: [uuid] } : undefined,
      employee: isOrg ? undefined : { uuids: [uuid] },
      inherit: env.PUBLIC_INHERIT_MANAGER,
      isOrg: isOrg,
      ...tenseToValidity(tense, $date),
    }),
    isOrg ? fetchUnitManagers() : undefined,
  ]).then(async ([res, unitManagers]) => {
    // Each unit appears once in the response however many rows point at it
    const namesByUuid = new Map(
      res.referencedUnits?.objects.map((unit) => [unit.uuid, unit.validities] as const)
    )

    const rows = res.engagements.objects
      .flatMap((outer) => outer.validities)
      // TODO: Remove when GraphQL is able to do this for us
      .filter((obj) => {
        if (!tenseFilter(obj, tense)) return false
        // Check if engagement validity is in the current org_unit
        // TODO: Do this with GraphQL, when following issues are resolved (#65031) (#65303)
        if (isOrg && obj.org_unit_uuid !== uuid) return false
        return true
      })

    // A person is never their own manager: MO leaves out every manager role the
    // person held in the tense, and walks up the tree if none are left. So the
    // rows of anyone holding one of the unit's manager roles ask MO with that
    // person excluded.
    const managerPersons = new Set(
      unitManagers?.map((manager) => manager.person_response?.uuid)
    )
    const rowPersons = new Set(rows.map((row) => row.person_response.uuid))
    const managersExcludeSelf = new Map(
      await Promise.all(
        [...rowPersons]
          .filter((person) => managerPersons.has(person))
          .map(async (person) => [person, await fetchUnitManagers(person)] as const)
      )
    )

    return rows.map((obj) => {
      const org_unit_names = namesByUuid.get(obj.org_unit_response?.uuid) ?? []
      // MO neither ends nor validates the link when its role ends, so an
      // engagement can point at a former manager indefinitely. Only a
      // role active on the row's date counts; otherwise the row shows the
      // standard manager.
      const explicitManager = findValidityAt(
        obj.explicit_manager?.validities,
        clampDateToValidity($date, obj.validity)
      )
      const managers = unitManagers
        ? managersExcludeSelf.get(obj.person_response.uuid) ?? unitManagers
        : obj.managers ?? []
      return {
        ...obj,
        managers: managersDuringEngagement(managers, obj.validity),
        explicitManager: explicitManager,
        // A vacant explicit manager is only identifiable by its unit.
        explicitManagerUnitName: findClosestValidityWithin(
          explicitManager?.org_unit_response.validities,
          obj.validity,
          $date
        )?.name,
        org_unit_names: org_unit_names,
        // Precomputed so column sorting matches the displayed name
        org_unit_name: findClosestValidityWithin(org_unit_names, obj.validity, $date)
          ?.name,
        person_name: findClosestValidityWithin(
          obj.person_response.validities,
          obj.validity,
          $date
        )?.name,
      }
    })
  })
</script>

{#await dataPromise}
  <tr class="leading-5 border-t border-base-300 text-base-content">
    <td class="text-sm p-4">{capital($_("loading"))}</td>
  </tr>
{:then data}
  {#each sortData(data, $sortKey, $sortDirection) as engagement, i}
    <tr
      class="{i % 2 === 0 ? '' : 'bg-base-200'} 
      leading-5 border-t border-base-300 text-base-content"
    >
      <td class="text-sm p-4">
        {#if isOrg}
          <NameWithHistory
            id="{engagement.uuid}-person"
            validities={engagement.person_response.validities}
            rowValidity={engagement.validity}
            fallback={engagement.person_response.uuid}
            href="{base}/employee/{engagement.person_response.uuid}"
          />
        {:else}
          <NameWithHistory
            id={engagement.uuid}
            validities={engagement.org_unit_names}
            rowValidity={engagement.validity}
            fallback={engagement.org_unit_response?.uuid}
            href="{base}/organisation/{engagement.org_unit_response?.uuid}"
            on:click={() => updateGlobalNavigation(engagement.org_unit_response?.uuid)}
          />
        {/if}
      </td>
      {#if env.PUBLIC_SHOW_EXTENSION_4}
        <td class="text-sm p-4">
          {engagement.extension_4 ? engagement.extension_4 : ""}
        </td>
      {/if}
      <td class="text-sm p-4">{engagement.user_key}</td>
      <td class="text-sm p-4"
        >{env.PUBLIC_SHOW_JOB_FUNCTION_USER_KEY
          ? `${engagement.job_function_response.current?.user_key} - ${engagement.job_function_response.current?.name}`
          : engagement.job_function_response.current?.name}</td
      >
      {#if env.PUBLIC_SHOW_EXTENSION_1}
        <td class="text-sm p-4"
          >{engagement.extension_1 ? engagement.extension_1 : ""}</td
        >
      {/if}
      {#if env.PUBLIC_SHOW_ENGAGEMENT_TITLE}
        <td class="text-sm p-4">{engagement.title?.current?.name ?? ""}</td>
      {/if}
      <td class="text-sm p-4">{engagement.engagement_type_response?.current?.name}</td>
      {#if env.PUBLIC_SHOW_ITUSER_CONNECTIONS}
        <td class="text-sm p-4">
          {#each engagement.itusers as ituser}
            {@const state = findClosestValidityWithin(
              ituser.validities,
              engagement.validity,
              $date
            )}
            {#if state}
              <div>
                {findClosestValidityWithin(
                  state.itsystem_response.validities,
                  engagement.validity,
                  $date
                )?.name ?? state.itsystem_response.uuid}, {state.user_key}
              </div>
            {/if}
          {/each}
        </td>
      {/if}
      <td class="text-sm p-4">
        {#if engagement.explicitManager}
          {#if engagement.explicitManager.person_response}
            <a href="{base}/employee/{engagement.explicitManager.person_response.uuid}">
              {managerName(engagement.explicitManager)}
            </a>
          {:else}
            {@const unitUuid = engagement.explicitManager.org_unit_response.uuid}
            <a
              href="{base}/organisation/{unitUuid}#manager"
              on:click={() => updateGlobalNavigation(unitUuid)}
            >
              {capital($_("vacant"))} ({engagement.explicitManagerUnitName ?? unitUuid})
            </a>
          {/if}
          <span title={capital($_("explicit_manager"))}>
            <Icon
              icon={personCheckOutlineRounded}
              class="inline"
              width="16"
              height="16"
            />
          </span>
        {:else if engagement.managers.length > 1}
          <!-- If there's more than 1 manager, create a list -->
          <!-- Extra if/else logic implemented, so we can add <a>-tags to the managers -->
          <ul>
            {#each engagement.managers as manager}
              <li>
                {#if manager.person_response}
                  <a href="{base}/employee/{manager.person_response.uuid}">
                    • {managerName(manager)}
                  </a>
                {:else}
                  • {capital($_("vacant"))}
                {/if}
              </li>
            {/each}
          </ul>
          <!-- If there's only 1 manager and it's not vacant -->
        {:else if engagement.managers[0]?.person_response}
          <a href="{base}/employee/{engagement.managers[0].person_response.uuid}">
            {managerName(engagement.managers[0])}
          </a>
          <!-- 1 vacant manager -->
        {:else if engagement.managers[0]}
          {capital($_("vacant"))}
        {:else}
          {capital(
            $_("no_item", { values: { item: $_("manager", { values: { n: 1 } }) } })
          )}
        {/if}
      </td>
      {#if env.PUBLIC_SHOW_PRIMARY_ENGAGEMENT}
        <td class="text-sm p-4">{engagement.primary_response?.current?.name ?? ""}</td>
      {/if}
      <ValidityTableCell validity={engagement.validity} />
      <td class="flex p-4 gap-2 justify-end">
        <a href={`${base}/auditlog/${engagement.uuid}`}>
          <Icon icon={historyRounded} width="25" height="25" />
        </a>
        <a
          href="{base}/{$page.url.pathname?.split(
            '/'
          )[1]}/{uuid}/edit/engagement/{engagement.uuid}{formatQueryDates(
            engagement.validity
          )}"
        >
          <Icon icon={editSquareOutlineRounded} width="25" height="25" />
        </a>
        <a
          href="{base}/{$page.url.pathname?.split(
            '/'
          )[1]}/{uuid}/terminate/engagement/{engagement.uuid}"
        >
          <Icon icon={cancelOutlineRounded} width="25" height="25" />
        </a>
      </td>
    </tr>
  {:else}
    <tr class="leading-5 border-t border-base-300 text-base-content">
      <td class="text-sm p-4"
        >{capital(
          $_("no_item", { values: { item: $_("engagement", { values: { n: 2 } }) } })
        )}</td
      >
    </tr>
  {/each}
{:catch}
  <tr class="leading-5 border-t border-base-300 text-base-content">
    <td class="text-sm p-4">{capital($_("load_error"))}</td>
  </tr>
{/await}
