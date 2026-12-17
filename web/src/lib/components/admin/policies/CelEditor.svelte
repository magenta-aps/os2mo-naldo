<script lang="ts">
  import { _ } from "svelte-i18n"
  import { capital } from "$lib/utils/helpers"
  import { createEventDispatcher, onDestroy } from "svelte"
  import { checkCelSyntax } from "$lib/utils/cel"

  export let id: string
  export let value: string
  export let disabled = false
  // Required, but empty
  export let missing = false
  // MO's explanation of why it refused the condition on the last save
  export let moError: string | undefined = undefined

  const dispatch = createEventDispatcher<{ change: string }>()

  // A typo shows once typing pauses, not at every half-typed keystroke, and
  // goes as soon as the condition parses again
  let settled = value
  let timer: ReturnType<typeof setTimeout> | undefined
  const settle = (condition: string, delay: number) => {
    clearTimeout(timer)
    timer = setTimeout(() => (settled = condition), delay)
  }
  onDestroy(() => clearTimeout(timer))

  const onInput = (e: Event & { currentTarget: HTMLTextAreaElement }) => {
    dispatch("change", e.currentTarget.value)
    settle(e.currentTarget.value, 500)
  }

  $: syntax = checkCelSyntax(value)
  $: syntaxWarning =
    !syntax.valid && !checkCelSyntax(settled).valid ? syntax.message : undefined
  $: border =
    missing || moError
      ? "textarea-error"
      : syntaxWarning
      ? "textarea-warning"
      : "focus:textarea-primary"
</script>

<div class="form-control">
  <div class="pb-1 text-base-content">
    <label for={id} class="text-sm pb-1">
      {capital($_("policies.condition"))}
    </label>
    <textarea
      {id}
      {value}
      {disabled}
      spellcheck="false"
      on:input={onInput}
      on:blur={() => settle(value, 0)}
      class="textarea textarea-bordered max-h-96 textarea-sm rounded text-base font-normal font-mono w-full focus:outline-0 {border}"
    />
  </div>
  {#if missing}
    <span class="text-xs text-error">
      {$_("validation.is_required", { values: { field: $_("policies.condition") } })}
    </span>
  {/if}
  {#if moError}
    <pre class="text-xs text-error font-mono whitespace-pre-wrap">{moError}</pre>
  {:else if syntaxWarning}
    <pre
      class="text-xs text-warning font-mono whitespace-pre-wrap"
      data-cel-syntax>{syntaxWarning}</pre>
  {/if}
</div>
