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
  findMutatorGroup,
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
    for (const mutator of Object.values(Mutator))
      expect(GROUPS).toContain(findMutatorGroup(mutator))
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
    ["org_create", Collection.Organisation],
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

describe("findCelErrors", () => {
  // As MO answers a condition that does not parse
  const moError = (rule: string, condition: string) =>
    Object.assign(new Error("GraphQL Error"), {
      response: { errors: [{ message: mo(rule, condition) }] },
    })
  const mo = (rule: string, condition: string) =>
    `Variable '$state' got invalid value '${condition}' at 'state.${rule}.condition'; Expected type 'CEL'. INVALID_ARGUMENT: ERROR: <input>:1:8: Syntax error: mismatched input '<EOF>' expecting ':'\n | ${condition}\n | .......^ [INVALID_ARGUMENT]`

  it("finds the write grant of a rule, counting each mutator", () => {
    const draft = fromPolicy(policy)
    // write_rules: address_create, address_update (grant 1), address_terminate (grant 2)
    const errors = findCelErrors(draft, moError("write_rules[2]", "{{ nope"))
    expect([...errors.keys()]).toEqual([draft.writes[1].id])
    expect(errors.get(draft.writes[1].id)).toBe(
      "ERROR: <input>:1:8: Syntax error: mismatched input '<EOF>' expecting ':'\n | {{ nope\n | .......^"
    )
  })

  it("skips empty read grants, which are not sent", () => {
    const draft = fromPolicy(policy)
    draft.reads.unshift(newReadGrant(Collection.Class))
    const errors = findCelErrors(draft, moError("read_rules[1]", "{{"))
    expect([...errors.keys()]).toEqual([draft.reads[2].id])
  })

  it("ignores other errors", () => {
    expect(
      findCelErrors(
        fromPolicy(policy),
        Object.assign(new Error("GraphQL Error"), {
          response: { errors: [{ message: "No policy approved the access" }] },
        })
      ).size
    ).toBe(0)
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
