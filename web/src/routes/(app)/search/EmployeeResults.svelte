<script lang="ts">
  import { _ } from "svelte-i18n"
  import { base } from "$app/paths"
  import { capital } from "$lib/utils/helpers"
  import { sortKey, sortDirection } from "$lib/stores/sorting"
  import { sortData } from "$lib/utils/sorting"
  import { findClosestValidity } from "$lib/utils/validities"
  import ValidityTableCell from "$lib/components/shared/ValidityTableCell.svelte"
  import type { AdvancedEmployeeSearchQuery } from "./query.generated"

  type Employee = AdvancedEmployeeSearchQuery["page"]["objects"][0]
  export let rows: Employee[]

  // engagements_response carries the same filter as the search, so every
  // engagement here is one the search matched. A person can hold several;
  // the first is shown, which is why the column is not sortable.
  const row = (employee: Employee) => {
    const validity = employee.validities[0]
    const engagement = validity?.engagements_response?.objects[0]?.validities[0]
    const unit = engagement
      ? findClosestValidity(
          engagement.org_unit_response.validities,
          engagement.validity.from
        )
      : undefined
    return {
      uuid: employee.uuid,
      name: validity?.name ?? "",
      unit: unit?.name ?? "",
      validity: engagement?.validity,
    }
  }

  $: sorted = sortData(rows.map(row), $sortKey, $sortDirection)
</script>

{#each sorted as employee, i}
  <tr
    class="{i % 2 === 0 ? '' : 'bg-base-200'}
      leading-5 border-t border-base-300 text-base-content"
  >
    <td class="text-sm p-4">
      <a class="link" href="{base}/employee/{employee.uuid}">{employee.name}</a>
    </td>
    <td class="text-sm p-4">{employee.unit}</td>
    {#if employee.validity}
      <ValidityTableCell validity={employee.validity} />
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
