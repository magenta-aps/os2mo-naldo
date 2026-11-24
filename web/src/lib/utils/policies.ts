import {
  Collection,
  GraphQlVersion,
  Mutator,
  PolicySelectorKind,
  type PolicyStateInput,
} from "$lib/graphql/types"
import { GRAPHQL_VERSION_NAME } from "$lib/graphql/version"

// A group is one row of the permission grid: a collection with the mutators
// that write it, or mutators without a collection of their own.
export type GroupKey = Collection | "events" | "policies" | "files" | "other"

// Mutators are named <entity>_<action>, with a one-word action, and the
// entity says which group they write.
const MUTATOR_ENTITIES = new Map<string, GroupKey>([
  ["address", Collection.Address],
  ["addresses", Collection.Address],
  ["association", Collection.Association],
  ["itassociation", Collection.Association],
  ["class", Collection.Class],
  ["employee", Collection.Employee],
  ["engagement", Collection.Engagement],
  ["engagements", Collection.Engagement],
  ["event", "events"],
  ["event_listener", Collection.Listener],
  ["event_namespace", Collection.Namespace],
  ["facet", Collection.Facet],
  ["itsystem", Collection.ItSystem],
  ["ituser", Collection.ItUser],
  ["itusers", Collection.ItUser],
  ["kle", Collection.Kle],
  ["leave", Collection.Leave],
  ["manager", Collection.Manager],
  ["managers", Collection.Manager],
  ["org", Collection.Organisation],
  ["org_unit", Collection.OrganisationUnit],
  ["owner", Collection.Owner],
  ["policy", "policies"],
  ["related_unit", Collection.RelatedUnit],
  ["related_units", Collection.RelatedUnit],
  ["rolebinding", Collection.RoleBinding],
  ["rolebindings", Collection.RoleBinding],
  ["rolebinding_rule", Collection.RolebindingRule],
  ["upload", "files"],
])

// Collections and mutators MO adds after the frontend's schema still show up,
// in the "other" group, so editing a policy never drops a rule.
export const findMutatorGroup = (mutator: string): GroupKey =>
  MUTATOR_ENTITIES.get(mutator.slice(0, mutator.lastIndexOf("_"))) ?? "other"

export const findCollectionGroup = (collection: string): GroupKey =>
  Object.values(Collection).includes(collection as Collection)
    ? (collection as Collection)
    : "other"

export const GROUPS: GroupKey[] = [
  ...Object.values(Collection),
  "events",
  "files",
  "policies",
]

export const filterMutatorsByGroup = (group: GroupKey): string[] =>
  Object.values(Mutator).filter((mutator) => findMutatorGroup(mutator) === group)

export type ReadGrant = {
  id: number
  collection: string
  fields: string[]
  condition: string
  graphql_version: GraphQlVersion
}

// Write rules with one condition share a grant, so the grid can show a
// collection's mutators as one set of checkboxes. A grant expands to one
// write rule per mutator.
export type WriteGrant = {
  id: number
  group: GroupKey
  mutators: string[]
  condition: string
  graphql_version: GraphQlVersion
}

export type PolicyDraft = {
  uuid: string
  name: string
  description: string
  active: boolean
  managed: boolean
  roles: string[]
  // Selectors of kinds the editor does not show, kept as they are
  otherSelectors: { kind: PolicySelectorKind; value: string }[]
  reads: ReadGrant[]
  writes: WriteGrant[]
}

type PolicyIn = {
  uuid: string
  name: string
  description: string
  active: boolean
  managed: boolean
  selectors: { kind: PolicySelectorKind; value: string }[]
  read_rules: {
    collection: string
    fields: string[]
    condition: string
    graphql_version: GraphQlVersion
  }[]
  write_rules: { mutator: string; condition: string; graphql_version: GraphQlVersion }[]
}

let nextId = 0
export const grantId = () => ++nextId

export const emptyDraft = (uuid: string): PolicyDraft => ({
  uuid,
  name: "",
  description: "",
  active: true,
  managed: false,
  roles: [],
  otherSelectors: [],
  reads: [],
  writes: [],
})

export const newReadGrant = (collection: string): ReadGrant => ({
  id: grantId(),
  collection,
  fields: [],
  condition: "true",
  // In the version the frontend speaks, so the condition's filters match the
  // schema the editor introspects for field names
  graphql_version: GRAPHQL_VERSION_NAME,
})

export const newWriteGrant = (group: GroupKey): WriteGrant => ({
  id: grantId(),
  group,
  mutators: [],
  condition: "true",
  graphql_version: GRAPHQL_VERSION_NAME,
})

export const fromPolicy = (policy: PolicyIn): PolicyDraft => {
  const writes = new Map<string, WriteGrant>()
  for (const rule of policy.write_rules) {
    const group = findMutatorGroup(rule.mutator)
    const key = JSON.stringify([group, rule.condition, rule.graphql_version])
    const grant = writes.get(key)
    if (grant) {
      grant.mutators.push(rule.mutator)
    } else {
      writes.set(key, {
        id: grantId(),
        group,
        mutators: [rule.mutator],
        condition: rule.condition,
        graphql_version: rule.graphql_version,
      })
    }
  }
  return {
    uuid: policy.uuid,
    name: policy.name,
    description: policy.description,
    active: policy.active,
    managed: policy.managed,
    roles: policy.selectors
      .filter((s) => s.kind === PolicySelectorKind.Role)
      .map((s) => s.value),
    otherSelectors: policy.selectors.filter((s) => s.kind !== PolicySelectorKind.Role),
    reads: policy.read_rules.map((rule) => ({
      id: grantId(),
      collection: rule.collection,
      fields: [...rule.fields],
      condition: rule.condition,
      graphql_version: rule.graphql_version,
    })),
    writes: [...writes.values()],
  }
}

export const toState = (draft: PolicyDraft): PolicyStateInput => ({
  name: draft.name.trim(),
  description: draft.description,
  active: draft.active,
  selectors: [
    ...draft.roles.map((value) => ({ kind: PolicySelectorKind.Role, value })),
    ...draft.otherSelectors,
  ],
  // A grant without fields or mutators grants nothing, so it is no rule at all
  read_rules: draft.reads
    .filter((grant) => grant.fields.length)
    .map((grant) => ({
      collection: grant.collection as Collection,
      fields: grant.fields,
      condition: grant.condition.trim(),
      graphql_version: grant.graphql_version,
    })),
  write_rules: draft.writes.flatMap((grant) =>
    grant.mutators.map((mutator) => ({
      mutator: mutator as Mutator,
      condition: grant.condition.trim(),
      graphql_version: grant.graphql_version,
    }))
  ),
})

export type ValidationErrors = {
  nameMissing: boolean
  // Grants whose condition is empty. Empty grants are not saved, so theirs do
  // not count. A syntax error is only a warning: MO decides when saving.
  missingConditions: Set<number>
}

export const validateDraft = (draft: PolicyDraft): ValidationErrors => {
  const saved = [
    ...draft.reads.filter((grant) => grant.fields.length),
    ...draft.writes.filter((grant) => grant.mutators.length),
  ]
  const missing = saved.filter((grant) => !grant.condition.trim())
  return {
    nameMissing: !draft.name.trim(),
    missingConditions: new Set(missing.map((grant) => grant.id)),
  }
}

export const hasErrors = (errors: ValidationErrors) =>
  errors.nameMissing || errors.missingConditions.size > 0

export const filterGrantsByGroup = (draft: PolicyDraft, group: GroupKey) => ({
  reads: draft.reads.filter((grant) => findCollectionGroup(grant.collection) === group),
  writes: draft.writes.filter((grant) => grant.group === group),
})

// Everything granted in the group, taken out of the draft
export const removeGroup = (draft: PolicyDraft, group: GroupKey): PolicyDraft => ({
  ...draft,
  reads: draft.reads.filter((grant) => findCollectionGroup(grant.collection) !== group),
  writes: draft.writes.filter((grant) => grant.group !== group),
})

// The groups to show, in grid order: those the policy grants something in, and
// those just added to grant something in. The rest are offered to be added.
export const visibleGroups = (draft: PolicyDraft, added: GroupKey[] = []): GroupKey[] =>
  [...GROUPS, "other" as const].filter((group) => {
    const { reads, writes } = filterGrantsByGroup(draft, group)
    return reads.length || writes.length || added.includes(group)
  })

export const addableGroups = (
  draft: PolicyDraft,
  added: GroupKey[] = []
): GroupKey[] => {
  const visible = visibleGroups(draft, added)
  return GROUPS.filter((group) => !visible.includes(group))
}

// MO checks that every condition parses while it reads the variables, and names
// a condition that does not by the index of its rule in the state sent:
//   Variable '$state' got invalid value '…' at 'state.write_rules[0].condition';
//   Expected type 'CEL'. INVALID_ARGUMENT: ERROR: <input>:1:8: Syntax error: …
const CEL_ERROR =
  /at 'state\.(read_rules|write_rules)\[(\d+)\]\.condition'; Expected type 'CEL'\.\s*([\s\S]*)$/

// The messages MO answers a failed request with. They carry no error codes.
const moErrorMessages = (err: unknown): string[] =>
  (err as { response?: { errors?: { message: string }[] } }).response?.errors?.map(
    (e) => e.message
  ) ?? []

// The grants whose conditions MO rejected, by grant id, with MO's explanation.
// Indices are into the rules toState sends, so empty grants are skipped and a
// write grant counts once per mutator.
export const findCelErrors = (
  draft: PolicyDraft,
  err: unknown
): Map<number, string> => {
  const reads = draft.reads.filter((grant) => grant.fields.length)
  const writes = draft.writes.flatMap((grant) => grant.mutators.map(() => grant))
  const errors = new Map<number, string>()
  for (const message of moErrorMessages(err)) {
    const match = CEL_ERROR.exec(message)
    if (!match) continue
    const [, kind, index, detail] = match
    const grant = (kind === "read_rules" ? reads : writes)[Number(index)]
    if (grant && !errors.has(grant.id))
      errors.set(
        grant.id,
        detail
          .replace(/^INVALID_ARGUMENT:\s*/, "")
          .replace(/\s*\[INVALID_ARGUMENT\]\s*$/, "")
      )
  }
  return errors
}

export const copyDraft = (
  draft: PolicyDraft,
  uuid: string,
  name: string
): PolicyDraft => ({
  ...draft,
  uuid,
  name,
  managed: false,
})

// Policies are readable by admins only, so other users get this on every page
export const isAccessDenied = (err: unknown): boolean =>
  moErrorMessages(err).includes("No policy approved the access")

export type PolicyLoad = PolicyDraft | "missing" | "no_access"

// Whether loading gave a policy, rather than a refusal or, while loading, nothing
export const isDraft = (load: PolicyLoad | undefined): load is PolicyDraft =>
  typeof load === "object"
