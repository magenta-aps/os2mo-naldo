// Codegen plugin: what the policy editor's simple mode can build a condition
// from: the fields of each collection's filter, and the collection each
// mutator's UUID arguments identify.
// What it cannot offer is listed at the top of the generated file, so a field
// MO adds or removes shows in its diff.
const {
  getNamedType,
  getNullableType,
  isEnumType,
  isInputObjectType,
  isListType,
  isNonNullType,
  isScalarType,
} = require("graphql")

// Filters that hold a filter like any other, but exclude what it matches
const NEGATIONS = ["not", "exclude"]

// The collection the UUID in an arg identifies (see `argsOf`), where the
// inference gets it wrong or cannot tell; `null` leaves one to the advanced
// editor. Keyed by schema coordinate, GraphQL's name for a field's full name:
// `<InputType>.<field>`, or `Mutation.<mutator>(<argument>:)`.
const ARG_OVERRIDES = {
  // The input names them `_uuid`, the class `facet`, `parent` and `it_system`
  "ClassCreateInput.facet_uuid": "Facet",
  "ClassCreateInput.parent_uuid": "Class",
  "ClassCreateInput.it_system_uuid": "ITSystem",
  "ClassUpdateInput.facet_uuid": "Facet",
  "ClassUpdateInput.parent_uuid": "Class",
  "ClassUpdateInput.it_system_uuid": "ITSystem",
  // Stored as a related class and manager, which the engagement does not show
  "EngagementCreateInput.title": "Class",
  "EngagementCreateInput.explicit_manager": "Manager",
  "EngagementUpdateInput.title": "Class",
  "EngagementUpdateInput.explicit_manager": "Manager",
  // The unit shows them as `unit_type` and `org_unit_hierarchy_model`
  "OrganisationUnitCreateInput.org_unit_type": "Class",
  "OrganisationUnitCreateInput.org_unit_hierarchy": "Class",
  "OrganisationUnitUpdateInput.org_unit_type": "Class",
  "OrganisationUnitUpdateInput.org_unit_hierarchy": "Class",
  // Related units are written under their origin, which MO's owner rule checks
  // too; MO ignores the input's `uuid`
  "RelatedUnitsUpdateInput.origin": "OrganisationUnit",
  "RelatedUnitsUpdateInput.uuid": null,
  // A rule keeps its role on its current revision
  "RolebindingRuleCreateInput.role": "Class",
  "RolebindingRuleUpdateInput.role": "Class",
  // These deletes return no object to infer from
  "ListenerDeleteInput.uuid": "Listener",
  "RolebindingRuleDeleteInput.uuid": "RolebindingRule",
}

const isListOf = (type, scalar) => {
  const nullable = getNullableType(type)
  return isListType(nullable) && getNamedType(nullable).name === scalar
}

const isRequired = (filterField) =>
  isNonNullType(filterField.type) && filterField.defaultValue === undefined

const isUuid = (type) => {
  const nullable = getNullableType(type)
  return isScalarType(nullable) && nullable.name === "UUID"
}

// What simple mode can build from, and what it cannot offer
const collect = (schema, argOverrides) => {
  const enumValues = (name) => {
    const type = schema.getType(name)
    if (!type) throw new Error(`MO's schema has no ${name} enum`)
    return type.getValues().map((value) => value.name)
  }
  const collections = enumValues("Collection")
  const mutators = enumValues("Mutator")
  const leftOut = []

  // The collection a type is, or holds the Response of
  const typeCollection = (type) => {
    const name = getNamedType(type).name.replace(/Response$/, "")
    return collections.includes(name) ? name : undefined
  }

  // The collection whose filter this is
  const filterCollection = (type) => {
    const match = /^(.+)Filter$/.exec(getNamedType(type).name)
    return match && collections.includes(match[1]) ? match[1] : undefined
  }

  // Whether a rule leaves a filter field out
  const ruledOutField = (filterField) => {
    const typeName = getNamedType(filterField.type).name
    return (
      filterField.deprecationReason != null ||
      NEGATIONS.includes(filterField.name) ||
      typeName === "DateTime" ||
      typeName.endsWith("RegistrationFilter") ||
      // Free-text search
      filterField.name === "query"
    )
  }

  // What simple mode offers for a filter field, if anything
  const fieldKind = (filterField) => {
    if (ruledOutField(filterField)) return undefined
    const fieldType = getNullableType(filterField.type)
    if (isInputObjectType(fieldType) && filterCollection(fieldType))
      return { kind: "filter", collection: filterCollection(fieldType) }
    if (filterField.name === "uuids" && isListOf(filterField.type, "UUID"))
      return { kind: "uuids" }
    if (isListOf(filterField.type, "String")) return { kind: "strings" }
    if (isEnumType(fieldType))
      return { kind: "enum", values: fieldType.getValues().map((value) => value.name) }
    return undefined
  }

  // The fields simple mode offers on a collection's filter
  const filterFields = (filterType) => {
    const fields = {}
    for (const filterField of Object.values(filterType.getFields())) {
      const kind = fieldKind(filterField)
      if (kind) {
        // The builder includes a required field in every filter it builds
        fields[filterField.name] = isRequired(filterField)
          ? { ...kind, required: true }
          : kind
        continue
      }
      const coordinate = `${filterType.name}.${filterField.name}`
      if (isRequired(filterField))
        throw new Error(
          `${coordinate} is required, but simple mode cannot offer it, so no ` +
            "filter it built would be valid: teach fieldKind about it"
        )
      if (!ruledOutField(filterField))
        leftOut.push(`${coordinate} (${filterField.type})`)
    }
    return fields
  }

  const filters = {}
  for (const collection of collections) {
    const filterType = schema.getType(`${collection}Filter`)
    if (isInputObjectType(filterType)) filters[collection] = filterFields(filterType)
  }

  // A mutator's args: what a condition can read of it under `args`. Each is a
  // top-level argument of the mutation (a delete's `uuid`), or a field of its
  // `input` (`input.org_unit`). A bulk mutator's input is a list, so it is one
  // arg, which is left out with the other lists. `definition` is that argument
  // or input field in the schema.
  const argsOf = (mutator, mutatorField) =>
    mutatorField.args.flatMap((argument) => {
      const inputType = getNullableType(argument.type)
      if (argument.name !== "input" || !isInputObjectType(inputType))
        return [
          {
            path: argument.name,
            coordinate: `Mutation.${mutator}(${argument.name}:)`,
            definition: argument,
          },
        ]
      return Object.values(inputType.getFields()).map((inputField) => ({
        path: `input.${inputField.name}`,
        coordinate: `${inputType.name}.${inputField.name}`,
        definition: inputField,
      }))
    })

  // The collection the UUID in an arg identifies: `null` if the overrides leave
  // it out, `undefined` if simple mode cannot tell. MO states no such link, so it
  // comes from what the mutator writes: `uuid` is the object itself, any other
  // arg the field of the same name on it (`Association.association_type:
  // Class`), or its `_response` twin.
  const argCollection = (arg, writtenCollection) => {
    if (arg.coordinate in argOverrides) return argOverrides[arg.coordinate]
    const name = arg.definition.name
    if (name === "uuid") return writtenCollection
    const fields = writtenCollection
      ? schema.getType(writtenCollection).getFields()
      : {}
    const fieldCollection = (fieldName) =>
      fields[fieldName] && typeCollection(fields[fieldName].type)
    // The plain field may hold just the uuid (`Class.owner: UUID`), with the
    // object on its `_response` twin
    return fieldCollection(name) ?? fieldCollection(`${name}_response`)
  }

  // The collection each UUID arg of a mutator identifies, by its path
  const mutatorTargets = (mutator, mutatorField) => {
    const writtenCollection = typeCollection(mutatorField.type)
    const targets = {}
    for (const arg of argsOf(mutator, mutatorField)) {
      // Lists are left out too: a condition needs only one match, so it cannot
      // require all of a list
      if (!isUuid(arg.definition.type) || arg.definition.deprecationReason != null)
        continue
      const collection = argCollection(arg, writtenCollection)
      if (collection) targets[arg.path] = collection
      else if (collection === undefined)
        leftOut.push(`${arg.coordinate} (points into no known collection)`)
    }
    return targets
  }

  const mutation = schema.getMutationType()
  const mutatorArgs = {}
  for (const mutator of mutators) {
    // A refresh is granted whole, with any integration to send its events to:
    // what it refreshes is a filter, and where it sends them no collection
    if (mutator.endsWith("_refresh")) continue
    // The enum is MO's list of mutators, which a mutation may have left
    const mutatorField = mutation.getFields()[mutator]
    if (!mutatorField) {
      leftOut.push(`Mutator.${mutator} (no mutation of that name)`)
      continue
    }
    const targets = mutatorTargets(mutator, mutatorField)
    if (Object.keys(targets).length) mutatorArgs[mutator] = targets
  }

  const exists = (coordinate) => {
    const argMatch = /^Mutation\.(\w+)\((\w+):\)$/.exec(coordinate)
    if (argMatch) {
      const [, mutator, argName] = argMatch
      const mutatorField = mutation.getFields()[mutator]
      return Boolean(mutatorField?.args.some((argument) => argument.name === argName))
    }
    const [typeName, fieldName] = coordinate.split(".")
    return Boolean(schema.getType(typeName)?.getFields?.()[fieldName])
  }

  // Why an override decides nothing, if it does
  const overrideProblem = (coordinate, collection) => {
    if (!exists(coordinate)) return `${coordinate} (not in MO's schema)`
    if (collection !== null && !collections.includes(collection))
      return `${coordinate} (${collection} is no collection)`
    return undefined
  }
  const stale = Object.entries(argOverrides)
    .map(([coordinate, collection]) => overrideProblem(coordinate, collection))
    .filter(Boolean)

  return { filters, mutatorArgs, leftOut, stale }
}

const generate = ({ filters, mutatorArgs, leftOut, stale }) => {
  const json = (value) => JSON.stringify(value, null, 2)
  // A comment listing the entries, or nothing without any
  const section = (title, entries) =>
    entries.length
      ? ["//", `// ${title}`, ...entries.map((entry) => `// - ${entry}`)]
      : []
  return [
    "// Generated by codegen/policyConditions.cjs from MO's schema.",
    ...section(
      "Left to the advanced editor, as simple mode cannot offer them:",
      leftOut
    ),
    ...section("ARG_OVERRIDES entries that decide nothing:", stale),
    "",
    "export type FilterField = (",
    '  | { kind: "filter"; collection: string }',
    '  | { kind: "uuids" }',
    '  | { kind: "strings" }',
    '  | { kind: "enum"; values: string[] }',
    ") & { required?: true }",
    "",
    `export const filters: Record<string, Record<string, FilterField>> = ${json(
      filters
    )}`,
    "",
    `export const mutatorArgs: Record<string, Record<string, string>> = ${json(
      mutatorArgs
    )}`,
    "",
  ].join("\n")
}

module.exports = {
  collect,
  plugin: (schema) => generate(collect(schema, ARG_OVERRIDES)),
}
