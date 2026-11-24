// The policy editor's model of a policy.
//
// MO stores what a policy permits as flat rules, each with a CEL condition: a
// read rule grants fields of one collection, a write rule grants one mutator.
// The editor edits grants instead. A read grant is one read rule. A write grant
// is the write rules that share a condition, so a collection's mutators show as
// one set of checkboxes. Grants are shown in groups, the rows of the permission
// grid. The draft is the policy being edited; toState turns it into the state
// MO declares, and fromPolicy turns MO's policy into a draft.

import {
  Collection,
  GraphQlVersion,
  Mutator,
  PolicySelectorKind,
  type PolicyStateInput,
} from "$lib/graphql/types"
import { GRAPHQL_VERSION_NAME } from "$lib/graphql/version"

// Grants and drafts

export type ReadGrant = {
  id: number
  collection: string
  fields: string[]
  condition: string
  graphql_version: GraphQlVersion
}

export type WriteGrant = {
  id: number
  // Stored, unlike a read grant's group, which follows from its collection:
  // a write grant without mutators still belongs to the row it was added in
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

// Groups: the rows of the permission grid

// A collection with the mutators that write it, or mutators without a
// collection of their own
export type GroupKey = Collection | "events" | "policies" | "files" | "other"

// Not offered, as Organisation is easily mistaken for an organisation unit.
// Rules a policy already has for it show under "other", so saving keeps them.
const HIDDEN_COLLECTIONS: string[] = [Collection.Organisation]

// The groups that can be added, in grid order. "other" is not one: it only
// holds what a newer MO grants, see findMutatorGroup.
export const GROUPS: GroupKey[] = [
  ...Object.values(Collection).filter((c) => !HIDDEN_COLLECTIONS.includes(c)),
  "events",
  "files",
  "policies",
]

// Mutators are named <entity>_<action>, with a one-word action, and the
// entity says which group they write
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

// Rules for collections or mutators newer than the generated enums go in the
// "other" group instead of being skipped: saving declares the whole policy, so
// a rule the editor does not show would be deleted
export const findMutatorGroup = (mutator: string): GroupKey =>
  MUTATOR_ENTITIES.get(mutator.slice(0, mutator.lastIndexOf("_"))) ?? "other"

export const findCollectionGroup = (collection: string): GroupKey =>
  Object.values(Collection).includes(collection as Collection) &&
  !HIDDEN_COLLECTIONS.includes(collection)
    ? (collection as Collection)
    : "other"

const isInGroup = (grant: ReadGrant | WriteGrant, group: GroupKey) =>
  ("collection" in grant ? findCollectionGroup(grant.collection) : grant.group) ===
  group

export const filterMutatorsByGroup = (group: GroupKey): string[] =>
  Object.values(Mutator).filter((mutator) => findMutatorGroup(mutator) === group)

export const filterGrantsByGroup = (draft: PolicyDraft, group: GroupKey) => ({
  reads: draft.reads.filter((grant) => isInGroup(grant, group)),
  writes: draft.writes.filter((grant) => isInGroup(grant, group)),
})

// Everything granted in the group, taken out of the draft
export const removeGroup = (draft: PolicyDraft, group: GroupKey): PolicyDraft => ({
  ...draft,
  reads: draft.reads.filter((grant) => !isInGroup(grant, group)),
  writes: draft.writes.filter((grant) => !isInGroup(grant, group)),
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

// New drafts and grants

let nextId = 0
const grantId = () => ++nextId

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

// From MO's policy to a draft, and back

// A policy as MO sends it. Collections and mutators are strings rather than the
// generated enums, as a newer MO sends some the enums do not have.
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

// A grant without fields or mutators grants nothing, so it is no rule at all
const isSaved = (grant: ReadGrant | WriteGrant) =>
  ("fields" in grant ? grant.fields : grant.mutators).length > 0

// The rules sent, each with the grant it came from
const toRules = (draft: PolicyDraft) => ({
  read_rules: draft.reads.filter(isSaved).map((grant) => ({
    grant: grant.id,
    rule: {
      collection: grant.collection as Collection,
      fields: grant.fields,
      condition: grant.condition.trim(),
      graphql_version: grant.graphql_version,
    },
  })),
  write_rules: draft.writes.flatMap((grant) =>
    grant.mutators.map((mutator) => ({
      grant: grant.id,
      rule: {
        mutator: mutator as Mutator,
        condition: grant.condition.trim(),
        graphql_version: grant.graphql_version,
      },
    }))
  ),
})

export const toState = (draft: PolicyDraft): PolicyStateInput => {
  const rules = toRules(draft)
  return {
    name: draft.name.trim(),
    description: draft.description,
    active: draft.active,
    selectors: [
      ...draft.roles.map((value) => ({ kind: PolicySelectorKind.Role, value })),
      ...draft.otherSelectors,
    ],
    read_rules: rules.read_rules.map(({ rule }) => rule),
    write_rules: rules.write_rules.map(({ rule }) => rule),
  }
}

// The grant each rule toState sends came from, by the rule's position. MO
// names a condition it refuses only by that position.
export type RuleSources = { read_rules: number[]; write_rules: number[] }

export const findRuleSources = (draft: PolicyDraft): RuleSources => {
  const rules = toRules(draft)
  return {
    read_rules: rules.read_rules.map(({ grant }) => grant),
    write_rules: rules.write_rules.map(({ grant }) => grant),
  }
}

// Validation

export type ValidationErrors = {
  nameMissing: boolean
  // Grants whose condition is empty. Empty grants are not saved, so theirs do
  // not count. A syntax error is only a warning: MO decides when saving.
  missingConditions: Set<number>
}

export const validateDraft = (draft: PolicyDraft): ValidationErrors => {
  const saved = [...draft.reads, ...draft.writes].filter(isSaved)
  const missing = saved.filter((grant) => !grant.condition.trim())
  return {
    nameMissing: !draft.name.trim(),
    missingConditions: new Set(missing.map((grant) => grant.id)),
  }
}

export const hasErrors = (errors: ValidationErrors) =>
  errors.nameMissing || errors.missingConditions.size > 0

// MO's errors

// The messages MO answers a failed request with. They carry no error codes.
const moErrorMessages = (err: unknown): string[] =>
  (err as { response?: { errors?: { message: string }[] } }).response?.errors?.map(
    (e) => e.message
  ) ?? []

// MO refuses a condition that does not compile with one error per rule, and
// names the rule only in the message text (graphql-core's wording, then
// cel-expr-python's):
//   Variable '$state' got invalid value '…' at 'state.write_rules[1].condition';
//   Expected type 'CEL'. INVALID_ARGUMENT: ERROR: <input>:1:20: … [INVALID_ARGUMENT]
// A stand-in until MO sends the rule as data. Should the wording change, the
// errors no longer match and the form shows MO's message as it is.
const CEL_ERROR =
  /at 'state\.(read_rules|write_rules)\[(\d+)\]\.condition'; Expected type 'CEL'\.\s*([\s\S]*)$/

export type CelErrors = {
  // cel's explanation, by grant id
  byGrant: Map<number, string>
  // Whether every message MO sent was placed on a grant
  complete: boolean
}

export const findCelErrors = (sources: RuleSources, err: unknown): CelErrors => {
  const byGrant = new Map<number, string>()
  let complete = true
  for (const message of moErrorMessages(err)) {
    const match = CEL_ERROR.exec(message)
    const grant = match
      ? sources[match[1] as keyof RuleSources][Number(match[2])]
      : undefined
    if (!match || grant === undefined) {
      complete = false
      continue
    }
    // A write grant is one rule per mutator, so MO can name it more than once
    if (!byGrant.has(grant))
      byGrant.set(
        grant,
        match[3]
          .replace(/^INVALID_ARGUMENT:\s*/, "")
          .replace(/\s*\[INVALID_ARGUMENT\]\s*$/, "")
      )
  }
  return { byGrant, complete: complete && byGrant.size > 0 }
}

// Loading a policy

// Policies are readable by admins only, so other users get this on every page
export const isAccessDenied = (err: unknown): boolean =>
  moErrorMessages(err).includes("No policy approved the access")

export type PolicyLoad = PolicyDraft | "missing" | "no_access"

// Whether loading gave a policy, rather than a refusal or, while loading, nothing
export const isDraft = (load: PolicyLoad | undefined): load is PolicyDraft =>
  typeof load === "object"
