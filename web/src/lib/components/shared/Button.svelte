<script lang="ts">
  import { _ } from "svelte-i18n"
  import type { IconifyIcon } from "@iconify/types"
  import Icon from "@iconify/svelte"
  import infoOutlineRounded from "@iconify/icons-material-symbols/info-outline-rounded"

  export let type: "button" | "submit" = "submit"
  export let title: string | undefined = undefined
  export let outline: boolean = false
  export let disabled: boolean = false
  export let href: string | undefined = undefined

  export let icon: IconifyIcon | undefined = undefined
  export let width: string = "25"
  export let height: string = "25"

  export let spinner: boolean = false
  export let extraClasses: string = ""
  export let info: string | undefined = undefined
  // For destructive actions, such as deleting
  export let danger = false

  $: colour = danger ? "btn-error" : "btn-primary"
  $: solidText = danger ? "text-error-content" : "text-primary-content"
</script>

{#if href}
  <a
    {href}
    class="btn btn-sm {colour} {outline
      ? 'btn-outline'
      : solidText} rounded-sm normal-case font-normal hover:no-underline {extraClasses}"
  >
    {#if icon}
      <Icon {icon} {width} {height} />
    {/if}
    {#if title}
      {title}
    {/if}
  </a>
{:else}
  <div
    class={info ? "relative inline-block tooltip tooltip-bottom" : ""}
    data-tip={info && disabled ? info : undefined}
  >
    <button
      {type}
      class="btn btn-sm {colour} {outline
        ? 'btn-outline'
        : solidText} rounded-sm normal-case font-normal {extraClasses}"
      on:click
      {disabled}
    >
      {#if icon && spinner}
        <span
          class="loading loading-spinner"
          style="width: {width}px; height: {height}px"
        />
      {:else if icon}
        <Icon {icon} {width} {height} />
      {/if}
      {#if title}
        {title}
      {/if}
      {#if spinner && !icon}<span class="loading loading-spinner" />{/if}
      {#if info && disabled}
        <Icon icon={infoOutlineRounded} color="red" width="15" height="15" />
      {/if}
    </button>
  </div>
{/if}
