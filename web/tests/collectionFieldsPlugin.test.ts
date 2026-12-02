import { createRequire } from "module"
import { describe, expect, it } from "vitest"

// The plugin runs under codegen as CommonJS; the schema has to come from the
// same copy of graphql.
const require = createRequire(import.meta.url)
const { buildSchema } = require("graphql")
const { plugin } = require("../codegen/collectionFields.cjs")

// The generated module's object, as the app imports it
const generate = (sdl: string) => {
  const output: string = plugin(buildSchema(sdl))
  return JSON.parse(output.slice(output.indexOf("= ") + 2))
}

describe("collectionFields plugin", () => {
  it("lists each collection's fields, with the deprecated ones apart", () => {
    expect(
      generate(`
        enum Collection { Address Class }
        type Address { value: String, user_key: String, old: String @deprecated(reason: "gone") }
        type Class { name: String }
        type Query { addresses: [Address] }
      `)
    ).toEqual({
      Address: { fields: ["user_key", "value"], deprecated: ["old"] },
      Class: { fields: ["name"], deprecated: [] },
    })
  })

  it("skips a collection without an object type of its own name", () => {
    expect(
      generate(`
        enum Collection { Address Missing }
        type Address { value: String }
        type Query { addresses: [Address] }
      `)
    ).toEqual({ Address: { fields: ["value"], deprecated: [] } })
  })

  it("fails without a Collection enum", () => {
    expect(() => plugin(buildSchema(`type Query { ok: Boolean }`))).toThrow(
      "no Collection enum"
    )
  })
})
