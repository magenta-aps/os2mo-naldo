import {
  Collection,
  GraphQlVersion,
  Mutator,
  PolicySelectorKind,
} from "$lib/graphql/types"
import {
  addableGroups,
  copyDraft,
  emptyDraft,
  filterGrantsByGroup,
  filterMutatorsByGroup,
  findCelErrors,
  findCollectionGroup,
  findMutatorGroup,
  findRuleSources,
  fromPolicy,
  GROUPS,
  hasErrors,
  isAccessDenied,
  isDraft,
  newReadGrant,
  newWriteGrant,
  removeGroup,
  toState,
  validateDraft,
  visibleGroups,
  type GroupKey,
} from "$lib/utils/policies"
import { describe, expect, it } from "vitest"
import { groupLabel } from "$lib/components/admin/policies/labels"

const V29 = GraphQlVersion.Version_29

const policy = {
  uuid: "policy-1",
  name: "Address auditor",
  description: "Reads addresses",
  active: true,
  managed: false,
  selectors: [
    { kind: PolicySelectorKind.Role, value: "auditor" },
    { kind: PolicySelectorKind.Role, value: "admin" },
  ],
  read_rules: [
    {
      collection: "Address",
      fields: ["user_key"],
      condition: "true",
      graphql_version: V29,
    },
    {
      collection: "Address",
      fields: ["value"],
      condition: '{"uuids": [token.uuid]}',
      graphql_version: V29,
    },
  ],
  write_rules: [
    { mutator: "address_create", condition: "true", graphql_version: V29 },
    { mutator: "address_update", condition: "true", graphql_version: V29 },
    { mutator: "address_terminate", condition: "false", graphql_version: V29 },
    { mutator: "employee_update", condition: "true", graphql_version: V29 },
  ],
}

describe("mutator groups", () => {
  it("puts every mutator in a group the grid shows", () => {
    for (const mutator of Object.values(Mutator).filter((m) => m !== "org_create"))
      expect(GROUPS).toContain(findMutatorGroup(mutator))
  })

  it("does not offer Organisation, but shows its rules under other", () => {
    expect(GROUPS).not.toContain(Collection.Organisation)
    expect(findMutatorGroup("org_create")).toBe("other")
    expect(findCollectionGroup(Collection.Organisation)).toBe("other")
    const rules = {
      read_rules: [
        {
          collection: Collection.Organisation,
          fields: ["name"],
          condition: "true",
          graphql_version: V29,
        },
      ],
      write_rules: [{ mutator: "org_create", condition: "true", graphql_version: V29 }],
    }
    const draft = fromPolicy({ ...policy, ...rules })
    expect(visibleGroups(draft)).toEqual(["other"])
    expect(toState(draft)).toMatchObject(rules)
  })

  it("lists a collection's mutators under it", () => {
    expect(filterMutatorsByGroup(Collection.Address)).toEqual([
      "address_create",
      "address_delete",
      "address_refresh",
      "address_terminate",
      "address_update",
      "addresses_create",
    ])
  })

  it("groups a new action on a known entity by its name", () => {
    expect(findMutatorGroup("address_move")).toBe(Collection.Address)
    expect(findMutatorGroup("org_unit_merge")).toBe(Collection.OrganisationUnit)
  })

  it("puts a mutator of an unknown entity in the other group", () => {
    expect(findMutatorGroup("spaceship_launch")).toBe("other")
  })

  it.each([
    ["org_unit_create", Collection.OrganisationUnit],
    ["event_send", "events"],
    ["event_listener_declare", Collection.Listener],
    ["rolebinding_create", Collection.RoleBinding],
    ["rolebinding_rule_create", Collection.RolebindingRule],
    ["itassociation_create", Collection.Association],
    ["upload_file", "files"],
  ])("puts %s under its own entity", (mutator, group) => {
    expect(findMutatorGroup(mutator)).toBe(group)
  })
})

describe("fromPolicy", () => {
  it("splits the selectors into roles and the kinds it does not show", () => {
    const draft = fromPolicy({
      ...policy,
      selectors: [
        { kind: PolicySelectorKind.Role, value: "auditor" },
        { kind: "group" as PolicySelectorKind, value: "staff" },
      ],
    })
    expect(draft.roles).toEqual(["auditor"])
    expect(draft.otherSelectors).toEqual([{ kind: "group", value: "staff" }])
  })

  it("keeps one read grant per read rule", () => {
    const draft = fromPolicy(policy)
    expect(draft.reads.map((g) => [g.fields, g.condition])).toEqual([
      [["user_key"], "true"],
      [["value"], '{"uuids": [token.uuid]}'],
    ])
  })

  it("joins the write rules of a group with one condition into a grant", () => {
    const draft = fromPolicy(policy)
    expect(draft.writes.map((g) => [g.group, g.mutators, g.condition])).toEqual([
      ["Address", ["address_create", "address_update"], "true"],
      ["Address", ["address_terminate"], "false"],
      ["Employee", ["employee_update"], "true"],
    ])
  })

  it("keeps write rules apart when their versions differ", () => {
    const draft = fromPolicy({
      ...policy,
      write_rules: [
        { mutator: "address_create", condition: "true", graphql_version: V29 },
        {
          mutator: "address_update",
          condition: "true",
          graphql_version: GraphQlVersion.Version_25,
        },
      ],
    })
    expect(draft.writes).toHaveLength(2)
  })
})

describe("toState", () => {
  it("sends a rule MO holds twice back twice", () => {
    const twice = { mutator: "address_create", condition: "true", graphql_version: V29 }
    const state = toState(fromPolicy({ ...policy, write_rules: [twice, twice] }))
    expect(state.write_rules).toEqual([twice, twice])
  })

  it("gives back the policy it was read from", () => {
    const state = toState(fromPolicy(policy))
    expect(state).toEqual({
      name: policy.name,
      description: policy.description,
      active: policy.active,
      selectors: policy.selectors,
      read_rules: policy.read_rules,
      write_rules: policy.write_rules,
    })
  })

  it("writes the selectors of other kinds back", () => {
    const other = { kind: "group" as PolicySelectorKind, value: "staff" }
    const state = toState(
      fromPolicy({ ...policy, selectors: [...policy.selectors, other] })
    )
    expect(state.selectors).toContainEqual(other)
  })

  it("expands a write grant into a rule per mutator", () => {
    const draft = emptyDraft("new")
    draft.name = "Writers"
    draft.writes = [
      {
        ...newWriteGrant(Collection.Class),
        mutators: ["class_create", "class_update"],
      },
    ]
    expect(toState(draft).write_rules).toEqual([
      { mutator: "class_create", condition: "true", graphql_version: V29 },
      { mutator: "class_update", condition: "true", graphql_version: V29 },
    ])
  })

  it("leaves out grants without fields or mutators", () => {
    const draft = fromPolicy(policy)
    draft.reads.push(newReadGrant(Collection.Class))
    draft.writes.push(newWriteGrant(Collection.Class))
    expect(toState(draft)).toEqual(toState(fromPolicy(policy)))
  })

  it("trims the name and the conditions", () => {
    const draft = emptyDraft("new")
    draft.name = "  Readers "
    draft.reads = [
      { ...newReadGrant(Collection.Class), fields: ["name"], condition: " true\n" },
    ]
    const state = toState(draft)
    expect(state.name).toBe("Readers")
    expect(state.read_rules?.[0].condition).toBe("true")
  })
})

describe("validateDraft", () => {
  it("finds none in a valid draft", () => {
    expect(hasErrors(validateDraft(fromPolicy(policy)))).toBe(false)
  })

  it("flags a missing name", () => {
    const errors = validateDraft(fromPolicy({ ...policy, name: "  " }))
    expect(errors.nameMissing).toBe(true)
    expect(hasErrors(errors)).toBe(true)
  })

  it("flags an empty condition on the grant", () => {
    const draft = fromPolicy(policy)
    const read = { ...newReadGrant(Collection.Class), fields: ["name"], condition: "" }
    const write = {
      ...newWriteGrant(Collection.Class),
      mutators: ["class_create"],
      condition: " ",
    }
    draft.reads.push(read)
    draft.writes.push(write)
    expect([...validateDraft(draft).missingConditions]).toEqual([read.id, write.id])
  })

  it("leaves a condition with a typo to MO", () => {
    const draft = fromPolicy(policy)
    draft.reads.push({
      ...newReadGrant(Collection.Class),
      fields: ["name"],
      condition: '{"uuids": [token.uuid]',
    })
    expect(hasErrors(validateDraft(draft))).toBe(false)
  })

  it("does not flag empty grants, whose conditions do not matter", () => {
    const draft = fromPolicy(policy)
    draft.reads.push({ ...newReadGrant(Collection.Class), condition: "" })
    draft.writes.push({ ...newWriteGrant(Collection.Class), condition: "" })
    expect(hasErrors(validateDraft(draft))).toBe(false)
  })
})

describe("filterGrantsByGroup and visibleGroups", () => {
  it("finds the grants of a group", () => {
    const { reads, writes } = filterGrantsByGroup(
      fromPolicy(policy),
      Collection.Address
    )
    expect(reads).toHaveLength(2)
    expect(writes).toHaveLength(2)
  })

  it("shows the other group only when a rule needs it", () => {
    expect(visibleGroups(fromPolicy(policy))).not.toContain("other")
    const draft = fromPolicy({
      ...policy,
      read_rules: [
        {
          collection: "AccessLog",
          fields: ["id"],
          condition: "true",
          graphql_version: V29,
        },
      ],
    })
    expect(visibleGroups(draft)).toContain("other")
    expect(filterGrantsByGroup(draft, "other").reads).toHaveLength(1)
  })

  it("shows the groups the policy grants in, and those just added", () => {
    const draft = fromPolicy(policy)
    expect(visibleGroups(draft)).toEqual([Collection.Address, Collection.Employee])
    expect(visibleGroups(draft, [Collection.Class])).toEqual([
      Collection.Address,
      Collection.Class,
      Collection.Employee,
    ])
  })

  it("offers every other group to be added", () => {
    const addable = addableGroups(fromPolicy(policy), [Collection.Class])
    expect(addable).not.toContain(Collection.Address)
    expect(addable).not.toContain(Collection.Class)
    expect(addable).toContain(Collection.Facet)
    expect(addable).toContain("events")
    expect(addable).not.toContain("other")
  })
})

describe("findRuleSources", () => {
  it("skips empty grants and counts a write grant once per mutator", () => {
    const draft = emptyDraft("policy-1")
    const empty = newReadGrant(Collection.Address)
    const read = { ...newReadGrant(Collection.Address), fields: ["value"] }
    const both = {
      ...newWriteGrant(Collection.Address),
      mutators: ["address_create", "address_update"],
    }
    const one = { ...newWriteGrant(Collection.Employee), mutators: ["employee_update"] }
    draft.reads = [empty, read]
    draft.writes = [both, one]

    expect(findRuleSources(draft)).toEqual({
      read_rules: [read.id],
      write_rules: [both.id, both.id, one.id],
    })
    // In the order toState sends the rules
    expect(toState(draft).write_rules?.map((rule) => rule.mutator)).toEqual([
      "address_create",
      "address_update",
      "employee_update",
    ])
  })
})

describe("findCelErrors", () => {
  // MO's answer to a policy with an invalid read and write condition, as a
  // real MO sent it
  const moResponse = Object.assign(new Error("GraphQL Error"), {
    response: {
      errors: [
        {
          message:
            "Variable '$state' got invalid value '{\"uuids\": [token.uuid]' at 'state.read_rules[1].condition'; Expected type 'CEL'. INVALID_ARGUMENT: ERROR: <input>:1:23: Syntax error: mismatched input '<EOF>' expecting {'}', ','}\n | {\"uuids\": [token.uuid]\n | ......................^ [INVALID_ARGUMENT]",
          locations: [{ line: 1, column: 40 }],
        },
        {
          message:
            "Variable '$state' got invalid value 'token.uuid != null ? {\"collection\": \"Address\", \"filter\": {}} : true' at 'state.write_rules[1].condition'; Expected type 'CEL'. INVALID_ARGUMENT: ERROR: <input>:1:20: found no matching overload for '_?_:_' applied to '(bool, map(string, dyn), bool)'\n | token.uuid != null ? {\"collection\": \"Address\", \"filter\": {}} : true\n | ...................^ [INVALID_ARGUMENT]",
          locations: [{ line: 1, column: 40 }],
        },
      ],
    },
  })
  const sources = { read_rules: [11, 12], write_rules: [21, 22] }

  it("places each refused condition on the grant its rule came from", () => {
    const { byGrant, complete } = findCelErrors(sources, moResponse)
    expect(complete).toBe(true)
    expect([...byGrant.keys()]).toEqual([12, 22])
    expect(byGrant.get(12)).toBe(
      "ERROR: <input>:1:23: Syntax error: mismatched input '<EOF>' expecting {'}', ','}\n | {\"uuids\": [token.uuid]\n | ......................^"
    )
    expect(byGrant.get(22)).toMatch(/^ERROR: <input>:1:20: found no matching overload/)
  })

  it("names a write grant once, though MO refuses each of its mutators", () => {
    const { byGrant, complete } = findCelErrors(
      { read_rules: [11, 12], write_rules: [21, 21] },
      moResponse
    )
    expect([...byGrant.keys()]).toEqual([12, 21])
    expect(complete).toBe(true)
  })

  it("is incomplete when a message is not a refused condition", () => {
    const { byGrant, complete } = findCelErrors(
      sources,
      Object.assign(new Error("GraphQL Error"), {
        response: { errors: [{ message: "No policy approved the access" }] },
      })
    )
    expect(byGrant.size).toBe(0)
    expect(complete).toBe(false)
  })

  it("is incomplete when a rule is not one that was sent", () => {
    const { byGrant, complete } = findCelErrors(
      { read_rules: [11], write_rules: [21, 22] },
      moResponse
    )
    expect([...byGrant.keys()]).toEqual([22])
    expect(complete).toBe(false)
  })
})

describe("copyDraft", () => {
  it("copies the rules into a new, unmanaged policy", () => {
    const managed = fromPolicy({ ...policy, managed: true })
    const copy = copyDraft(managed, "policy-2", "Copy of it")
    expect(copy).toMatchObject({ uuid: "policy-2", name: "Copy of it", managed: false })
    expect(toState(copy)).toEqual({ ...toState(managed), name: "Copy of it" })
  })
})

describe("isAccessDenied", () => {
  const moAnswer = (message: string) =>
    Object.assign(new Error("GraphQL Error"), { response: { errors: [{ message }] } })

  it("recognises MO refusing a read", () => {
    expect(isAccessDenied(moAnswer("No policy approved the access"))).toBe(true)
  })

  it("leaves every other failure alone", () => {
    expect(isAccessDenied(moAnswer("Something else broke"))).toBe(false)
    expect(isAccessDenied(new Error("Failed to fetch"))).toBe(false)
  })
})

describe("removeGroup", () => {
  it("takes out everything granted in the group, and nothing else", () => {
    const draft = removeGroup(fromPolicy(policy), Collection.Address)
    expect(draft.reads).toEqual([])
    expect(draft.writes.map((grant) => grant.group)).toEqual([Collection.Employee])
    expect(visibleGroups(draft)).toEqual([Collection.Employee])
  })
})

describe("isDraft", () => {
  it("tells a loaded policy from a refusal and from nothing yet", () => {
    expect(isDraft(fromPolicy(policy))).toBe(true)
    expect(isDraft("missing")).toBe(false)
    expect(isDraft("no_access")).toBe(false)
    expect(isDraft(undefined)).toBe(false)
  })
})

describe("groupLabel", () => {
  // As svelte-i18n does, a key it has no message for gives nothing
  const t = (key: string) => (key === "address" ? "adresse" : (undefined as never))

  it("names a group by its label", () => {
    expect(groupLabel(Collection.Address, t)).toBe("adresse")
  })

  it("names a collection newer than the labels as MO does", () => {
    expect(groupLabel("AccessLog" as GroupKey, t)).toBe("AccessLog")
  })
})
