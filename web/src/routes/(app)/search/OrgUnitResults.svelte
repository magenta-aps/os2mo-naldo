<script lang="ts">
  import { _ } from "svelte-i18n"
  import { base } from "$app/paths"
  import { capital } from "$lib/utils/helpers"
  import { sortKey, sortDirection } from "$lib/stores/sorting"
  import { sortData } from "$lib/utils/sorting"
  import ValidityTableCell from "$lib/components/shared/ValidityTableCell.svelte"
  import type { AdvancedOrgUnitSearchQuery } from "./query.generated"

  type OrgUnit = AdvancedOrgUnitSearchQuery["page"]["objects"][0]
  export let rows: OrgUnit[]

  // A unit matching on a period can hold several validities within it; the
  // first is shown, which is why only the name column is sortable.
  const row = (orgUnit: OrgUnit) => {
    const validity = orgUnit.validities[0]
    return {
      uuid: orgUnit.uuid,
      name: validity?.name ?? "",
      parent: validity?.parent?.name ?? "",
      validity: validity?.validity,
    }
  }

  $: sorted = sortData(rows.map(row), $sortKey, $sortDirection)
</script>

{#each sorted as orgUnit, i}
  <tr
    class="{i % 2 === 0 ? '' : 'bg-base-200'}
      leading-5 border-t border-base-300 text-base-content"
  >
    <td class="text-sm p-4">
      <a class="link" href="{base}/organisation/{orgUnit.uuid}">{orgUnit.name}</a>
    </td>
    <td class="text-sm p-4">{orgUnit.parent}</td>
    {#if orgUnit.validity}
      <ValidityTableCell validity={orgUnit.validity} />
    {:else}
      <td class="text-sm p-4" />
    {/if}
    <td />
  </tr>
{:else}
  <tr class="leading-5 border-t border-base-300 text-base-content">
    <td class="text-sm p-4">{capital($_("no_results"))}</td>
  </tr>
{/each}
