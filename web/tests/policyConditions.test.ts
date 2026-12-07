import {
  readReadCondition,
  readWriteCondition,
  sharedArgs,
  writeReadCondition,
  writeWriteCondition,
  type ReadCondition,
  type WriteCondition,
} from "$lib/utils/policyConditions"
import { describe, expect, it } from "vitest"

const X = "11111111-1111-1111-1111-111111111111"
const Y = "22222222-2222-2222-2222-222222222222"

// The org unit tree under X
const inTree: WriteCondition = [
  {
    path: "input.org_unit",
    requirements: [
      { field: "ancestor", requirements: [{ field: "uuids", values: [X] }] },
    ],
  },
]

describe("read conditions", () => {
  it("grants always as true", () => {
    expect(writeReadCondition("Association", "always")).toBe("true")
    expect(readReadCondition("Association", "true")).toBe("always")
  })

  it("writes a filter on the rule's collection", () => {
    // Formand: associations whose type has the user key Formand
    const formand: ReadCondition = [
      {
        field: "association_type",
        requirements: [{ field: "user_keys", values: ["Formand"] }],
      },
    ]
    const cel = writeReadCondition("Association", formand)
    expect(cel).toBe(
      ["{", '  "association_type": {', '    "user_keys": ["Formand"]', "  }", "}"].join(
        "\n"
      )
    )
    expect(readReadCondition("Association", cel)).toEqual(formand)
  })

  it("writes an enum's one value, not a list", () => {
    const insights: ReadCondition = [{ field: "file_store", values: ["INSIGHTS"] }]
    const cel = writeReadCondition("File", insights)
    expect(cel).toContain('"file_store": "INSIGHTS"')
    expect(readReadCondition("File", cel)).toEqual(insights)
  })

  it("refuses a requirement that does not fit its field", () => {
    expect(() =>
      writeReadCondition("Association", [{ field: "org_unit", values: [X] }])
    ).toThrow("org_unit takes nested requirements, not values")
    expect(() =>
      writeReadCondition("Association", [{ field: "user_keys", requirements: [] }])
    ).toThrow("user_keys takes values, not nested requirements")
  })
})

describe("write conditions", () => {
  it("checks the object the arg identifies, if it was sent", () => {
    const cel = writeWriteCondition("engagement_create", inTree)
    expect(cel).toBe(
      [
        "has(args.input.org_unit) && args.input.org_unit != null ? dyn({",
        '  "collection": "OrganisationUnit",',
        '  "filter": {',
        '    "uuids": [args.input.org_unit],',
        '    "ancestor": {',
        `      "uuids": ["${X}"]`,
        "    }",
        "  }",
        "}) : false",
      ].join("\n")
    )
    expect(readWriteCondition("engagement_create", cel)).toEqual(inTree)
  })

  it("requires all of several args", () => {
    const both: WriteCondition = [
      ...inTree,
      {
        path: "input.person",
        requirements: [{ field: "user_keys", values: ["bruce"] }],
      },
    ]
    const cel = writeWriteCondition("engagement_create", both)
    expect(cel).toMatch(
      /^has\(args.input.org_unit\) && args.input.org_unit != null && has\(args.input.person\) && args.input.person != null \? dyn\(\{\n {2}"and": \[/
    )
    expect(readWriteCondition("engagement_create", cel)).toEqual(both)
  })

  it("checks a delete's own uuid", () => {
    const deleted: WriteCondition = [
      {
        path: "uuid",
        requirements: [
          { field: "org_unit", requirements: [{ field: "uuids", values: [X] }] },
        ],
      },
    ]
    const cel = writeWriteCondition("engagement_delete", deleted)
    expect(cel).toContain('"collection": "Engagement"')
    expect(cel).toContain('"uuids": [args.uuid]')
    expect(readWriteCondition("engagement_delete", cel)).toEqual(deleted)
  })

  it("leaves a bulk mutator to the advanced editor", () => {
    // Its input is a list, whose every element a condition would have to check
    expect(() => writeWriteCondition("engagements_create", inTree)).toThrow(
      "engagements_create has no arg input.org_unit in a collection"
    )
    const bulk = [
      "args.input.size() == 0 ? true : " +
        "args.input.all(input, has(input.org_unit) && input.org_unit != null) ? {",
      '  "and": args.input.map(input, {',
      '    "collection": "OrganisationUnit",',
      `    "filter": {"uuids": [input.org_unit], "ancestor": {"uuids": ["${X}"]}}`,
      "  })",
      "} : false",
    ].join("\n")
    expect(readWriteCondition("engagements_create", bulk)).toBeUndefined()
  })

  it("reads a condition whatever its whitespace and key order", () => {
    const cel = `has(args.input.org_unit) && args.input.org_unit != null ? dyn({"filter": {"ancestor": {"uuids": ["${X}"]}, "uuids": [args.input.org_unit]}, "collection": "OrganisationUnit"}) : false`
    expect(readWriteCondition("engagement_create", cel)).toEqual(inTree)
  })

  it("refuses a requirement on an arg's own uuids, which are the arg", () => {
    expect(() =>
      writeWriteCondition("engagement_create", [
        { path: "input.person", requirements: [{ field: "uuids", values: [Y] }] },
      ])
    ).toThrow("are the arg itself")
  })

  it("grants always as true", () => {
    expect(writeWriteCondition("engagement_create", "always")).toBe("true")
    expect(readWriteCondition("engagement_create", "true")).toBe("always")
  })
})

describe("conditions simple mode does not write", () => {
  it.each([
    ["a syntax error", "engagement_create", "{"],
    [
      "a comparison with the caller",
      "engagement_create",
      "args.input.person == token.uuid",
    ],
    [
      "no check that the arg was sent",
      "engagement_create",
      `{"collection": "OrganisationUnit", "filter": {"uuids": [args.input.org_unit]}}`,
    ],
    [
      "the wrong collection for the arg",
      "engagement_create",
      `has(args.input.org_unit) && args.input.org_unit != null ? dyn({"collection": "Class", "filter": {"uuids": [args.input.org_unit]}}) : false`,
    ],
    [
      "a field simple mode does not offer",
      "engagement_create",
      `has(args.input.org_unit) && args.input.org_unit != null ? dyn({"collection": "OrganisationUnit", "filter": {"uuids": [args.input.org_unit], "from_date": "2020-01-01"}}) : false`,
    ],
    [
      "a map MO's type check refuses, not made dyn",
      "engagement_create",
      `has(args.input.org_unit) && args.input.org_unit != null ? {"collection": "OrganisationUnit", "filter": {"uuids": [args.input.org_unit]}} : false`,
    ],
    ["an or", "engagement_create", `{"or": []}`],
    ["false", "engagement_create", "false"],
  ])("leaves %s to the advanced editor", (_, mutator, cel) => {
    expect(readWriteCondition(mutator, cel)).toBeUndefined()
  })

  it.each([
    ["a list of conditions", `{"and": [{"uuids": ["${X}"]}]}`],
    ["a negation", `{"not": {"uuids": ["${X}"]}}`],
    ["a computed value", `{"uuids": [token.uuid]}`],
    ["a single uuid, not a list", `{"uuids": "${X}"}`],
  ])("leaves a read filter with %s to the advanced editor", (_, cel) => {
    expect(readReadCondition("OrganisationUnit", cel)).toBeUndefined()
  })
})

describe("sharedArgs", () => {
  it("offers the args all of a grant's mutators have, in the same collection", () => {
    const shared = sharedArgs(["engagement_create", "engagement_update"])
    expect(shared["input.org_unit"]).toBe("OrganisationUnit")
    expect(shared["input.person"]).toBe("Employee")
  })

  it("drops an arg one of them lacks", () => {
    // A delete names its object by `uuid`, not `input.uuid`
    expect(sharedArgs(["engagement_update", "engagement_delete"])).toEqual({})
  })

  it("offers nothing without mutators", () => {
    expect(sharedArgs([])).toEqual({})
  })
})
