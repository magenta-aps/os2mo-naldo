import { parse } from "@marcbachmann/cel-js"
import { filters, mutatorArgs } from "$lib/graphql/policyConditions.generated"

// What the policy editor's simple mode builds a condition from, and the
// condition it writes: a filter MO's CEL evaluates to. See
// codegen/policyConditions.cjs for what simple mode can offer.

// One requirement on a filter: a field and the values it must have (one, for
// an enum), or a nested filter what the field holds must match
export type Requirement =
  | { field: string; values: string[] }
  | { field: string; requirements: Requirement[] }

// What a write rule requires of one value the mutator is called with: the
// object it identifies, found by `path` under `args`, must meet the requirements
export type ArgRequirement = { path: string; requirements: Requirement[] }

// "always" grants the rule whole; a list only when all of it holds
export type ReadCondition = "always" | Requirement[]
export type WriteCondition = "always" | ArgRequirement[]

type Expr =
  | { literal: string | boolean }
  | { raw: string }
  | { list: Expr[] }
  | { map: [string, Expr][] }

// Maps over several lines, so a condition reads well in the advanced editor
const print = (expr: Expr, indent = ""): string => {
  if ("literal" in expr) return JSON.stringify(expr.literal)
  if ("raw" in expr) return expr.raw
  const inner = `${indent}  `
  if ("list" in expr) {
    if (!expr.list.some((item) => "map" in item))
      return `[${expr.list.map((item) => print(item)).join(", ")}]`
    const items = expr.list.map((item) => `${inner}${print(item, inner)}`)
    return `[\n${items.join(",\n")}\n${indent}]`
  }
  if (!expr.map.length) return "{}"
  const entries = expr.map.map(
    ([key, value]) => `${inner}${JSON.stringify(key)}: ${print(value, inner)}`
  )
  return `{\n${entries.join(",\n")}\n${indent}}`
}

const filterExpr = (
  collection: string,
  requirements: Requirement[],
  fixed: [string, Expr][] = []
): Expr => ({
  map: [
    ...fixed,
    ...requirements.map((requirement): [string, Expr] => [
      requirement.field,
      requirementExpr(collection, requirement),
    ]),
  ],
})

const requirementExpr = (collection: string, requirement: Requirement): Expr => {
  const field = filters[collection]?.[requirement.field]
  if (!field) throw new Error(`${collection} has no filter field ${requirement.field}`)
  // A field holding a filter takes nested requirements, any other values
  if (field.kind === "filter") {
    if (!("requirements" in requirement))
      throw new Error(`${requirement.field} takes nested requirements, not values`)
    return filterExpr(field.collection, requirement.requirements)
  }
  if ("requirements" in requirement)
    throw new Error(`${requirement.field} takes values, not nested requirements`)
  if (field.kind === "enum") return { literal: requirement.values[0] }
  return { list: requirement.values.map((value) => ({ literal: value })) }
}

// The args a condition can require something of in a write grant: the mutators
// of a grant share one condition, so only args all of them have, each in the
// same collection
export const sharedArgs = (mutators: string[]): Record<string, string> => {
  const [first, ...rest] = mutators
  if (!first) return {}
  return Object.fromEntries(
    Object.entries(mutatorArgs[first] ?? {}).filter(([path, collection]) =>
      rest.every((mutator) => mutatorArgs[mutator]?.[path] === collection)
    )
  )
}

export const writeReadCondition = (
  collection: string,
  condition: ReadCondition
): string =>
  condition === "always" ? "true" : print(filterExpr(collection, condition))

export const writeWriteCondition = (
  mutator: string,
  condition: WriteCondition
): string => {
  if (condition === "always") return "true"
  if (!condition.length) throw new Error("A condition requires something")
  const checks = condition.map(({ path, requirements }): Expr => {
    const collection = mutatorArgs[mutator]?.[path]
    if (!collection) throw new Error(`${mutator} has no arg ${path} in a collection`)
    // The filter's own `uuids` is the arg itself
    if (requirements.some(({ field }) => field === "uuids"))
      throw new Error(`The uuids of ${path} are the arg itself`)
    const uuids: [string, Expr] = ["uuids", { list: [{ raw: `args.${path}` }] }]
    return {
      map: [
        ["collection", { literal: collection }],
        ["filter", filterExpr(collection, requirements, [uuids])],
      ],
    }
  })
  const required: Expr =
    checks.length === 1 ? checks[0] : { map: [["and", { list: checks }]] }
  // A value the caller did not send cannot meet a requirement on it. MO's `and`
  // takes conditions only, so this is checked around them, not among them. A
  // conditional's branches must have one type, which `dyn` gives the map; MO's
  // owner rules do the same.
  const sent = condition
    .map(({ path }) => `has(args.${path}) && args.${path} != null`)
    .join(" && ")
  return `${sent} ? dyn(${print(required)}) : false`
}

type Node = { op: string; args: unknown }

const parseCel = (cel: string): Node | undefined => {
  try {
    return parse(cel).ast as unknown as Node
  } catch {
    return undefined
  }
}

// The expression, without positions, and with each map's entries in one order
const normalize = (value: unknown): unknown => {
  // CEL's integers are BigInts, which JSON cannot hold; the `n` keeps `0` apart
  // from the string "0"
  if (typeof value === "bigint") return `${value}n`
  if (Array.isArray(value)) return value.map(normalize)
  if (!value || typeof value !== "object") return value
  const { op, args } = value as Node
  const normalized = normalize(args)
  if (op !== "map") return { op, args: normalized }
  const entries = normalized as unknown[][]
  const key = (entry: unknown[]) => JSON.stringify(entry[0])
  return { op, args: [...entries].sort((a, b) => key(a).localeCompare(key(b))) }
}

const same = (ast: Node, cel: string) => {
  const parsed = parseCel(cel)
  return (
    parsed !== undefined &&
    JSON.stringify(normalize(ast)) === JSON.stringify(normalize(parsed))
  )
}

// What a writer would write exactly this way, or nothing: whatever simple mode
// would not write itself is left to the advanced editor
const rewritten = <T>(
  ast: Node,
  candidate: T | undefined,
  write: (candidate: T) => string
) => {
  if (candidate === undefined) return undefined
  try {
    return same(ast, write(candidate)) ? candidate : undefined
  } catch {
    return undefined
  }
}

const isNode = (value: unknown, op: string): value is Node =>
  !!value && typeof value === "object" && (value as Node).op === op

const stringValue = (node: unknown) =>
  isNode(node, "value") && typeof node.args === "string" ? node.args : undefined

const readRequirements = (
  collection: string,
  map: Node,
  skip: string[] = []
): Requirement[] | undefined => {
  const requirements: Requirement[] = []
  for (const [keyNode, valueNode] of map.args as unknown[][]) {
    const key = stringValue(keyNode)
    if (key === undefined) return undefined
    if (skip.includes(key)) continue
    const field = filters[collection]?.[key]
    if (!field) return undefined
    if (field.kind === "filter") {
      if (!isNode(valueNode, "map")) return undefined
      const nested = readRequirements(field.collection, valueNode)
      if (!nested) return undefined
      requirements.push({ field: key, requirements: nested })
    } else if (field.kind === "enum") {
      const value = stringValue(valueNode)
      if (value === undefined) return undefined
      requirements.push({ field: key, values: [value] })
    } else {
      if (!isNode(valueNode, "list")) return undefined
      const values = (valueNode.args as unknown[]).map(stringValue)
      if (values.some((value) => value === undefined)) return undefined
      requirements.push({ field: key, values: values as string[] })
    }
  }
  return requirements
}

export const readReadCondition = (
  collection: string,
  cel: string
): ReadCondition | undefined => {
  const ast = parseCel(cel)
  if (!ast) return undefined
  const candidate =
    isNode(ast, "value") && ast.args === true
      ? "always"
      : isNode(ast, "map")
      ? readRequirements(collection, ast)
      : undefined
  return rewritten(ast, candidate, (candidate) =>
    writeReadCondition(collection, candidate)
  )
}

// `args.input.org_unit` is "input.org_unit"
const readPath = (node: unknown): string | undefined => {
  const names: string[] = []
  let current = node
  while (isNode(current, ".")) {
    const [object, name] = current.args as [unknown, string]
    names.unshift(name)
    current = object
  }
  return isNode(current, "id") && current.args === "args" ? names.join(".") : undefined
}

// A map of the shape the writer checks one arg with:
// `{"collection": C, "filter": {"uuids": [<arg>], …requirements}}`
const readCheck = (map: Node): ArgRequirement | undefined => {
  const entries = map.args as unknown[][]
  const entry = (pairs: unknown[][], key: string) =>
    pairs.find(([keyNode]) => stringValue(keyNode) === key)?.[1]
  const collection = stringValue(entry(entries, "collection"))
  const filter = entry(entries, "filter")
  if (!collection || !isNode(filter, "map")) return undefined
  const uuids = entry(filter.args as unknown[][], "uuids")
  const path = isNode(uuids, "list")
    ? readPath((uuids.args as unknown[])[0])
    : undefined
  const requirements = readRequirements(collection, filter, ["uuids"])
  return path && requirements ? { path, requirements } : undefined
}

// Every check in the condition, wherever it sits: the writer's guards and `and`
// around them are left to the comparison with what it writes
const readChecks = (node: unknown): ArgRequirement[] => {
  if (Array.isArray(node)) return node.flatMap(readChecks)
  if (!node || typeof node !== "object" || !("op" in node)) return []
  const check = isNode(node, "map") ? readCheck(node) : undefined
  return check ? [check] : readChecks((node as Node).args)
}

export const readWriteCondition = (
  mutator: string,
  cel: string
): WriteCondition | undefined => {
  const ast = parseCel(cel)
  if (!ast) return undefined
  if (isNode(ast, "value") && ast.args === true) return "always"
  const checks = readChecks(ast)
  return rewritten(ast, checks.length ? checks : undefined, (candidate) =>
    writeWriteCondition(mutator, candidate)
  )
}
