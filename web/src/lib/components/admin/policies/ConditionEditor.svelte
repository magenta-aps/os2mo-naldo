<script lang="ts">
  import { _ } from "svelte-i18n"
  import { capital } from "$lib/utils/helpers"
  import { createEventDispatcher } from "svelte"
  import { filters } from "$lib/graphql/policyConditions.generated"
  import { GRAPHQL_VERSION_NAME } from "$lib/graphql/version"
  import {
    readReadCondition,
    readWriteCondition,
    sharedArgs,
    writeReadCondition,
    writeWriteCondition,
    type ArgRequirement,
    type Requirement,
  } from "$lib/utils/policyConditions"
  import CelEditor from "./CelEditor.svelte"
  import RequirementList from "./conditions/RequirementList.svelte"
  import WriteConditionBuilder from "./conditions/WriteConditionBuilder.svelte"

  export let id: string
  export let kind: "read" | "write"
  // A read grant's collection
  export let collection: string | undefined = undefined
  // A write grant's mutators, which share its condition
  export let mutators: string[] = []
  export let value: string
  export let disabled = false
  // Required, but empty
  export let missing = false
  // MO's explanation of why it refused the condition on the last save
  export let moError: string | undefined = undefined
  // The GraphQL version MO reads the condition's filters in. Simple mode
  // builds filters of the editor's version only.
  export let version: string = GRAPHQL_VERSION_NAME

  type Mode = "always" | "only_when" | "advanced"

  const dispatch = createEventDispatcher<{ change: string }>()

  // A requirement without values, or one without requirements, at any depth.
  // Neither is a choice simple mode lets stand: MO matches no value in an
  // empty list, and anything in an empty filter.
  const unfinished = (requirements: Requirement[]): boolean =>
    !requirements.length ||
    requirements.some((requirement) =>
      "values" in requirement
        ? !requirement.values.length
        : unfinished(requirement.requirements)
    )
  const unfinishedModel = (model: Requirement[] | ArgRequirement[]): boolean =>
    kind === "read"
      ? unfinished(model as Requirement[])
      : !model.length ||
        (model as ArgRequirement[]).some(({ requirements }) => unfinished(requirements))

  // What simple mode makes of a condition, or nothing if it is advanced. It
  // takes the props it depends on, so a `$:` calling it re-runs when they
  // change.
  const toModel = (cel: string, collection: string | undefined, mutators: string[]) => {
    // Always, for any grant
    if (cel.trim() === "true") return "always"
    // A filter on the grant's collection
    if (kind === "read")
      return collection ? finished(readReadCondition(collection, cel)) : undefined
    // Checks on what the mutators are sent, read against each until one is
    // sent what it checks: the text is the same for all that are, and the
    // builder flags what the others are not sent
    for (const mutator of mutators) {
      const model = readWriteCondition(mutator, cel)
      if (model) return finished(model)
    }
    return undefined
  }
  // An unfinished condition, like `{}`, would show as an empty builder while
  // it matches everything or nothing
  const finished = <T extends Requirement[] | ArgRequirement[] | "always">(
    model: T | undefined
  ) => (Array.isArray(model) && unfinishedModel(model) ? undefined : model)

  // An unfinished condition is written as none, which the form asks for
  const toCel = (model: Requirement[] | ArgRequirement[]): string => {
    if (unfinishedModel(model)) return ""
    try {
      if (kind === "read")
        return collection ? writeReadCondition(collection, model as Requirement[]) : ""
      const args = model as ArgRequirement[]
      // A check on a value one of the mutators is not sent denies it every
      // call; the builder flags the check
      const shared = sharedArgs(mutators)
      if (args.some(({ path }) => !(path in shared))) return ""
      // Each mutator writes the same text for what all of them are sent
      return writeWriteCondition(mutators[0], args)
    } catch {
      return ""
    }
  }

  // Read once, on mount: the grant's condition is ours from here on, and a
  // condition read back on every change would loop
  const initial = toModel(value, collection, mutators)
  let mode: Mode =
    initial === "always"
      ? "always"
      : initial && version === GRAPHQL_VERSION_NAME
      ? "only_when"
      : "advanced"
  let requirements: Requirement[] =
    kind === "read" && Array.isArray(initial) ? (initial as Requirement[]) : []
  let args: ArgRequirement[] =
    kind === "write" && Array.isArray(initial) ? (initial as ArgRequirement[]) : []

  const emit = (cel: string) => {
    if (cel !== value) dispatch("change", cel)
  }

  // The condition apart from Always: what Advanced shows and Only when is
  // built from. Always leaves it be, so leaving Always brings it back.
  let text = value

  // A change of the condition itself, as opposed to choosing Always
  const write = (cel: string) => {
    text = cel
    emit(cel)
  }

  // Simple mode has nothing to build from here
  $: buildable =
    kind === "read"
      ? Object.keys(filters[collection ?? ""] ?? {}).length > 0
      : Object.keys(sharedArgs(mutators)).length > 0
  // Built, but not far enough to be written, which is why there is none
  $: built = kind === "read" ? requirements : args
  $: unfinishedBuilt =
    mode === "only_when" && built.length > 0 && unfinishedModel(built)
  // An advanced condition can turn simple only if simple mode would write it
  $: readable = toModel(value, collection, mutators)
  $: simpleAllowed = mode !== "advanced" || readable !== undefined
  $: ownVersion = version === GRAPHQL_VERSION_NAME

  const choose = (next: Mode) => {
    if (next === mode) return
    mode = next
    if (next === "always") emit("true")
    else if (next === "advanced") emit(text)
    else {
      const current = toModel(text, collection, mutators)
      if (kind === "read")
        requirements = Array.isArray(current) ? (current as Requirement[]) : []
      else args = Array.isArray(current) ? (current as ArgRequirement[]) : []
      // What the builder shows but cannot write, like a check a ticked mutator
      // is not sent, stays as it was until it is changed
      write(
        toCel(kind === "read" ? requirements : args) ||
          (Array.isArray(current) ? text : "")
      )
    }
  }

  // A mutator ticked or unticked changes what the condition may require, and
  // the text written for them; on mount, the saved text stays as it is
  let lastMutators = mutators.join()
  $: if (mutators.join() !== lastMutators) {
    lastMutators = mutators.join()
    if (mode === "only_when" && kind === "write") write(toCel(args))
  }

  const MODES: Mode[] = ["always", "only_when", "advanced"]
</script>

<div class="flex flex-col gap-2" data-condition-mode={mode}>
  <div class="flex flex-wrap items-center gap-4">
    <span class="text-sm">{capital($_("policies.condition_mode"))}</span>
    {#each MODES as option (option)}
      <label class="label cursor-pointer gap-2 py-0">
        <input
          type="radio"
          class="radio radio-primary radio-sm"
          name="{id}-mode"
          value={option}
          checked={mode === option}
          disabled={disabled ||
            (option === "only_when" && (!buildable || !simpleAllowed || !ownVersion))}
          on:change={() => choose(option)}
        />
        <span class="text-sm text-base-content"
          >{capital($_(`policies.mode_${option}`))}</span
        >
      </label>
    {/each}
  </div>

  {#if mode === "advanced"}
    {#if !simpleAllowed && buildable && ownVersion}
      <p class="text-xs text-base-content/70" data-not-simple>
        {capital($_("policies.not_simple"))}
      </p>
    {/if}
    <CelEditor
      id="{id}-condition"
      {value}
      {disabled}
      {missing}
      {moError}
      on:change={(e) => write(e.detail)}
    />
  {:else}
    {#if mode === "only_when"}
      {#if kind === "read" && collection}
        <RequirementList
          id="{id}-requirements"
          {collection}
          {requirements}
          {disabled}
          on:change={(e) => {
            requirements = e.detail
            write(toCel(requirements))
          }}
        />
      {:else if kind === "write"}
        <WriteConditionBuilder
          id="{id}-args"
          {mutators}
          condition={args}
          {disabled}
          on:change={(e) => {
            args = e.detail
            write(toCel(args))
          }}
        />
      {/if}
    {/if}
    {#if missing}
      <span class="text-xs text-error" data-missing>
        {#if unfinishedBuilt}
          {capital($_("policies.unfinished"))}
        {:else}
          {$_("validation.is_required", {
            values: { field: $_("policies.condition") },
          })}
        {/if}
      </span>
    {/if}
    {#if moError}
      <pre class="text-xs text-error font-mono whitespace-pre-wrap">{moError}</pre>
    {/if}
  {/if}
</div>
