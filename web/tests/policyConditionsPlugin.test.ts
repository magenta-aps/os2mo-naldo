import { createRequire } from "module"
import { describe, expect, it } from "vitest"

// The plugin runs under codegen as CommonJS; the schema has to come from the
// same copy of graphql.
const require = createRequire(import.meta.url)
const { buildSchema } = require("graphql")
const { collect, plugin } = require("../codegen/policyConditions.cjs")

const run = (sdl: string, argOverrides: Record<string, string | null> = {}) =>
  collect(buildSchema(sdl), argOverrides)

const BASE = `
  scalar UUID
  scalar DateTime
  type Query { ok: Boolean }
`

describe("filters", () => {
  const schema = `${BASE}
    enum Collection { Class Facet Organisation }
    enum Mutator { noop }
    type Mutation { noop: Boolean }

    input ClassRegistrationFilter { actors: [UUID!] }
    input ClassFilter {
      uuids: [UUID!]
      user_keys: [String!]
      facet: FacetFilter
      parent: ClassFilter
      not: ClassFilter
      exclude: ClassFilter
      facets: [UUID!] @deprecated(reason: "use facet")
      registration: ClassRegistrationFilter
      from_date: DateTime
      query: String
    }
    input FacetFilter { uuids: [UUID!], public: Boolean }
  `

  it("offers nested filters, the filter's own uuids and strings, by collection", () => {
    expect(run(schema).filters).toEqual({
      Class: {
        uuids: { kind: "uuids" },
        user_keys: { kind: "strings" },
        facet: { kind: "filter", collection: "Facet" },
        parent: { kind: "filter", collection: "Class" },
      },
      Facet: { uuids: { kind: "uuids" } },
    })
  })

  it("lists what it cannot offer, but not what its rules leave out", () => {
    expect(run(schema).leftOut).toEqual(["FacetFilter.public (Boolean)"])
  })

  describe("a required field", () => {
    const required = (fileStore: string) => `${BASE}
      enum Collection { File }
      enum Mutator { noop }
      type Mutation { noop: Boolean }
      enum FileStore { EXPORTS INSIGHTS }
      input FileFilter { file_store: ${fileStore}, file_names: [String!] }
    `

    it("is offered and marked, like an enum's one value", () => {
      expect(run(required("FileStore!")).filters).toEqual({
        File: {
          file_store: { kind: "enum", values: ["EXPORTS", "INSIGHTS"], required: true },
          file_names: { kind: "strings" },
        },
      })
    })

    it("fails generation when simple mode cannot offer it", () => {
      expect(() => run(required("Boolean!"))).toThrow(
        "FileFilter.file_store is required, but simple mode cannot offer it"
      )
    })
  })
})

describe("mutatorArgs", () => {
  const schema = `${BASE}
    enum Collection { Association Class Namespace OrganisationUnit }
    enum Mutator {
      association_create
      associations_create
      association_delete
      association_refresh
      class_create
      namespace_update
      policy_declare
    }

    type Class {
      uuid: UUID!
      owner: UUID
      owner_response: OrganisationUnitResponse
    }
    type ClassResponse { current: Class }
    type OrganisationUnit { uuid: UUID! }
    type OrganisationUnitResponse { current: OrganisationUnit }
    type Namespace { uuid: UUID!, owner: ClassResponse }
    type Association {
      uuid: UUID!
      association_type: Class @deprecated(reason: "use the response")
      association_type_response: ClassResponse
      org_unit: [OrganisationUnit!]!
    }
    type AssociationResponse { current: Association }
    type Policy { uuid: UUID! }
    type UUIDPaged { objects: [UUID!]! }

    input AssociationCreateInput {
      uuid: UUID
      association_type: UUID!
      org_unit: UUID!
      employee: UUID @deprecated(reason: "use person")
      substitutes: [UUID!]
      user_key: String
    }
    input ClassCreateInput { facet_uuid: UUID!, owner: UUID }
    input NamespaceUpdateInput { uuid: UUID!, owner: UUID }
    type Mutation {
      association_create(input: AssociationCreateInput!): AssociationResponse!
      associations_create(input: [AssociationCreateInput!]!): [AssociationResponse!]!
      association_delete(uuid: UUID!): AssociationResponse!
      association_refresh(filter: String, listener: UUID, owner: UUID): UUIDPaged!
      class_create(input: ClassCreateInput!): ClassResponse!
      namespace_update(input: NamespaceUpdateInput!): Namespace!
      policy_declare(uuid: UUID!): Policy
    }
  `

  it("maps each UUID argument to the collection it points into", () => {
    const { mutatorArgs } = run(schema, {
      "ClassCreateInput.facet_uuid": "Facet",
      "AssociationCreateInput.org_unit": null,
    })
    expect(mutatorArgs).toEqual({
      // Through the field of the same name, or its _response twin; `null` in
      // the mappings drops what the inference would get wrong
      association_create: {
        "input.uuid": "Association",
        "input.association_type": "Class",
      },
      // associations_create is not here: a bulk mutator is left to CEL
      // A delete's own argument
      association_delete: { uuid: "Association" },
      // Mapped by hand, and through the _response twin of a field holding
      // just the uuid
      class_create: { "input.facet_uuid": "Facet", "input.owner": "OrganisationUnit" },
      // A mutator returning its type, which holds a Response
      namespace_update: { "input.uuid": "Namespace", "input.owner": "Class" },
    })
  })

  it("lists the arguments it cannot place, but not what its rules leave out", () => {
    expect(run(schema).leftOut).toEqual([
      "ClassCreateInput.facet_uuid (points into no known collection)",
      "Mutation.policy_declare(uuid:) (points into no known collection)",
    ])
  })

  it("lists a mutator MO names but has no mutation for", () => {
    const sdl = `${BASE}
      enum Collection { Class }
      enum Mutator { noop gone }
      type Mutation { noop: Boolean }
    `
    expect(run(sdl).leftOut).toEqual(["Mutator.gone (no mutation of that name)"])
  })

  it("maps a top-level argument by hand, too", () => {
    expect(
      run(schema, { "Mutation.policy_declare(uuid:)": "Class" }).mutatorArgs
        .policy_declare
    ).toEqual({ uuid: "Class" })
  })

  it("lists overrides that decide nothing", () => {
    expect(
      run(schema, {
        "ClassCreateInput.gone": "Class",
        "Mutation.policy_declare(gone:)": null,
        "ClassCreateInput.facet_uuid": "Facte",
      }).stale
    ).toEqual([
      "ClassCreateInput.gone (not in MO's schema)",
      "Mutation.policy_declare(gone:) (not in MO's schema)",
      "ClassCreateInput.facet_uuid (Facte is no collection)",
    ])
  })
})

describe("the generated file", () => {
  it("lists what simple mode cannot offer at its top", () => {
    const output: string = plugin(
      buildSchema(`${BASE}
        enum Collection { Class }
        enum Mutator { noop }
        type Mutation { noop: Boolean }
        input ClassFilter { uuids: [UUID!], active: Boolean }
      `)
    )
    expect(output).toContain(
      "// Left to the advanced editor, as simple mode cannot offer them:\n" +
        "// - ClassFilter.active (Boolean)\n"
    )
    // Every real mapping names a coordinate this schema lacks
    expect(output).toContain("// - ClassCreateInput.facet_uuid (not in MO's schema)\n")
  })

  it("fails without MO's enums", () => {
    expect(() => plugin(buildSchema(BASE))).toThrow("no Collection enum")
  })
})
