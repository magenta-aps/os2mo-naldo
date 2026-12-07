// @vitest-environment jsdom

import { cleanup, fireEvent, render, within } from "@testing-library/svelte"
import { readable } from "svelte/store"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("$env/dynamic/public", () => ({ env: {} }))
vi.mock("$app/paths", () => ({ base: "" }))
vi.mock("$app/navigation", () => ({ goto: vi.fn() }))
// Translation keys, with their values, stand in for the translated text.
vi.mock("svelte-i18n", () => ({
  _: readable((key: string, options?: { values?: Record<string, unknown> }) =>
    options?.values ? `${key} ${JSON.stringify(options.values)}` : key
  ),
}))

// Picked uuids are named by a lookup in MO, which finds none here
vi.mock("$lib/http/client", () => ({
  graphQLClient: () => ({
    request: async () => ({
      org_units: { objects: [] },
      employees: { objects: [] },
      classes: { objects: [] },
    }),
  }),
}))

import RequirementList from "$lib/components/admin/policies/conditions/RequirementList.svelte"
import WriteConditionBuilder from "$lib/components/admin/policies/conditions/WriteConditionBuilder.svelte"
import type { ArgRequirement, Requirement } from "$lib/utils/policyConditions"
import { nameLabel } from "$lib/components/admin/policies/conditions/controls"

const X = "11111111-1111-1111-1111-111111111111"

afterEach(cleanup)

// The requirements each change sends, newest last
const renderList = (props: {
  collection: string
  requirements: Requirement[]
  excluded?: string[]
}) => {
  const changes: Requirement[][] = []
  const result = render(RequirementList, { props: { id: "test", ...props } })
  result.component.$on("change", (e: CustomEvent<Requirement[]>) =>
    changes.push(e.detail)
  )
  return { ...result, changes }
}

describe("RequirementList", () => {
  it("adds a requirement on the field chosen for it", async () => {
    const { container, getAllByText, changes } = renderList({
      collection: "Class",
      requirements: [{ field: "facet", requirements: [] }],
    })
    // The nested block's comes first, inside the requirement it belongs to
    await fireEvent.click(getAllByText("Policies.add_requirement").at(-1)!)
    expect(changes).toEqual([])
    const adding = container.querySelector(":scope > div > ul > [data-adding] select")
    await fireEvent.change(adding as HTMLSelectElement, {
      target: { value: "it_system" },
    })
    expect(changes.at(-1)).toEqual([
      { field: "facet", requirements: [] },
      { field: "it_system", requirements: [] },
    ])
    expect(container.querySelector("[data-adding]")).toBeNull()
  })

  it("drops a requirement being added before its field is chosen", async () => {
    const { container, getByText, getByLabelText, changes } = renderList({
      collection: "Class",
      requirements: [],
    })
    await fireEvent.click(getByText("Policies.add_requirement"))
    await fireEvent.click(getByLabelText("Policies.remove_requirement"))
    expect(container.querySelector("[data-adding]")).toBeNull()
    expect(changes).toEqual([])
  })

  it("hides a requirement being added once disabled", async () => {
    const { container, component, getByText } = renderList({
      collection: "Class",
      requirements: [],
    })
    await fireEvent.click(getByText("Policies.add_requirement"))
    expect(container.querySelector("[data-adding]")).not.toBeNull()
    await component.$set({ disabled: true })
    expect(container.querySelector("[data-adding]")).toBeNull()
  })

  it("offers each field once, and none the filter sets elsewhere", () => {
    const { container } = renderList({
      collection: "OrganisationUnit",
      requirements: [{ field: "ancestor", requirements: [] }],
      excluded: ["uuids"],
    })
    const select = container.querySelector("select") as HTMLSelectElement
    const options = [...select.options].map((option) => option.value)
    expect(options).toContain("ancestor")
    expect(options).toContain("user_keys")
    expect(options).not.toContain("uuids")
  })

  it("starts a field anew when another is chosen", async () => {
    const { container, changes } = renderList({
      collection: "Class",
      requirements: [{ field: "user_keys", values: ["Formand"] }],
    })
    const select = container.querySelector("select") as HTMLSelectElement
    await fireEvent.change(select, { target: { value: "facet" } })
    expect(changes.at(-1)).toEqual([{ field: "facet", requirements: [] }])
  })

  it("nests the requirements of a field holding a filter", async () => {
    const { container, getAllByText, changes } = renderList({
      collection: "OrganisationUnit",
      requirements: [{ field: "ancestor", requirements: [] }],
    })
    const nested = container.querySelector(
      '[data-requirement="ancestor"] [data-collection="OrganisationUnit"]'
    )
    expect(nested).not.toBeNull()
    // The nested block's button comes first
    await fireEvent.click(getAllByText("Policies.add_requirement")[0])
    const adding = nested!.querySelector("[data-adding] select") as HTMLSelectElement
    await fireEvent.change(adding, { target: { value: "uuids" } })
    expect(changes.at(-1)).toEqual([
      { field: "ancestor", requirements: [{ field: "uuids", values: [] }] },
    ])
  })

  it("removes a requirement", async () => {
    const { getByLabelText, changes } = renderList({
      collection: "Class",
      requirements: [{ field: "user_keys", values: ["Formand"] }],
    })
    await fireEvent.click(getByLabelText("Policies.remove_requirement"))
    expect(changes.at(-1)).toEqual([])
  })

  describe("values", () => {
    it("adds a typed value on enter, and removes one", async () => {
      const { container, getByLabelText, changes } = renderList({
        collection: "Class",
        requirements: [{ field: "user_keys", values: ["Formand"] }],
      })
      const input = container.querySelector("input") as HTMLInputElement
      await fireEvent.input(input, { target: { value: "Næstformand" } })
      await fireEvent.keyDown(input, { key: "Enter" })
      expect(changes.at(-1)).toEqual([
        { field: "user_keys", values: ["Formand", "Næstformand"] },
      ])
      await fireEvent.click(getByLabelText('policies.remove_value {"value":"Formand"}'))
      expect(changes.at(-1)).toEqual([{ field: "user_keys", values: [] }])
    })

    it("takes only a uuid where the values are uuids, of any version", async () => {
      const { container, queryByText, changes } = renderList({
        collection: "Class",
        requirements: [{ field: "uuids", values: [] }],
      })
      const input = container.querySelector("input") as HTMLInputElement
      await fireEvent.input(input, { target: { value: "Formand" } })
      // Not while it is typed, only once it is added
      expect(queryByText("Policies.invalid_uuid")).toBeNull()
      await fireEvent.keyDown(input, { key: "Enter" })
      expect(queryByText("Policies.invalid_uuid")).not.toBeNull()
      expect(changes).toEqual([])
      // A version 1 uuid, as data imported into MO may have
      const v1 = "f81d4fae-7dec-11d0-a765-00a0c91e6bf6"
      await fireEvent.input(input, { target: { value: v1 } })
      expect(queryByText("Policies.invalid_uuid")).toBeNull()
      await fireEvent.keyDown(input, { key: "Enter" })
      expect(changes.at(-1)).toEqual([{ field: "uuids", values: [v1] }])
    })

    it("clears a value it already has, without adding it twice", async () => {
      const { container, changes } = renderList({
        collection: "Class",
        requirements: [{ field: "user_keys", values: ["Formand"] }],
      })
      const input = container.querySelector("input") as HTMLInputElement
      await fireEvent.input(input, { target: { value: "Formand" } })
      await fireEvent.keyDown(input, { key: "Enter" })
      expect(changes).toEqual([])
      expect(input.value).toBe("")
    })

    it("chooses one of an enum's values", async () => {
      const { container, changes } = renderList({
        collection: "File",
        requirements: [{ field: "file_store", values: [] }],
      })
      const enumSelect = container.querySelectorAll("select")[1] as HTMLSelectElement
      await fireEvent.change(enumSelect, { target: { value: "INSIGHTS" } })
      expect(changes.at(-1)).toEqual([{ field: "file_store", values: ["INSIGHTS"] }])
    })

    it("keeps a required field, first among those offered", () => {
      const { container, queryByLabelText } = renderList({
        collection: "File",
        requirements: [{ field: "file_store", values: ["INSIGHTS"] }],
      })
      const fieldSelect = container.querySelector("select") as HTMLSelectElement
      expect(fieldSelect.disabled).toBe(true)
      expect(queryByLabelText("Policies.remove_requirement")).toBeNull()
    })

    it("offers a required field first when it is missing", async () => {
      const { container, getByText } = renderList({
        collection: "File",
        requirements: [],
      })
      await fireEvent.click(getByText("Policies.add_requirement"))
      const adding = container.querySelector(
        "[data-adding] select"
      ) as HTMLSelectElement
      const choices = [...adding.options].filter((option) => option.value)
      expect(choices.map((option) => option.value)).toEqual([
        "file_store",
        "file_names",
      ])
    })
  })
})

describe("WriteConditionBuilder", () => {
  const renderBuilder = (mutators: string[], condition: ArgRequirement[]) => {
    const changes: ArgRequirement[][] = []
    const result = render(WriteConditionBuilder, {
      props: { id: "test", mutators, condition },
    })
    result.component.$on("change", (e: CustomEvent<ArgRequirement[]>) =>
      changes.push(e.detail)
    )
    return { ...result, changes }
  }

  it("offers the sent values all the grant's mutators share", () => {
    const { container } = renderBuilder(
      ["engagement_create", "engagement_update"],
      [{ path: "input.org_unit", requirements: [] }]
    )
    const select = container.querySelector("select") as HTMLSelectElement
    const options = [...select.options].map((option) => option.value)
    expect(options).toContain("input.org_unit")
    expect(options).toContain("input.person")
    expect(options).not.toContain("uuid")
  })

  it("requires things of the object a sent value identifies, not its uuids", () => {
    const { container, getByText } = renderBuilder(
      ["engagement_create"],
      [{ path: "input.org_unit", requirements: [{ field: "user_keys", values: [] }] }]
    )
    // The collection by its singular name
    const label = 'org_unit {"n":1}'
    expect(
      getByText(`policies.sent_value_is ${JSON.stringify({ collection: label })}`)
    ).toBeTruthy()
    const arg = container.querySelector('[data-arg="input.org_unit"]') as HTMLElement
    const nested = arg.querySelector('[data-collection="OrganisationUnit"]')
    expect(nested).not.toBeNull()
    // `uuids` are the sent value itself
    const options = within(arg)
      .queryAllByLabelText("Policies.field")
      .flatMap((select) => [...(select as HTMLSelectElement).options])
    const values = options.map((option) => option.value)
    expect(values).toContain("user_keys")
    expect(values).not.toContain("uuids")
  })

  it("adds a requirement on the sent value chosen for it", async () => {
    const { container, getByText, changes } = renderBuilder(
      ["engagement_create"],
      [{ path: "input.engagement_type", requirements: [] }]
    )
    await fireEvent.click(getByText("Policies.add_sent_value"))
    expect(changes).toEqual([])
    const adding = container.querySelector("[data-adding] select") as HTMLSelectElement
    const choices = [...adding.options].map((option) => option.value)
    expect(choices).not.toContain("input.engagement_type")
    await fireEvent.change(adding, { target: { value: "input.org_unit" } })
    expect(changes.at(-1)).toEqual([
      { path: "input.engagement_type", requirements: [] },
      { path: "input.org_unit", requirements: [] },
    ])
  })

  it("flags a sent value a newly chosen mutator lacks, to be removed", async () => {
    const { container, getByLabelText, changes } = renderBuilder(
      ["engagement_update", "engagement_delete"],
      [{ path: "input.org_unit", requirements: [] }]
    )
    const arg = container.querySelector('[data-arg="input.org_unit"]') as HTMLElement
    expect(arg.querySelector("[data-not-shared]")).not.toBeNull()
    expect(arg.querySelector("select")).toBeNull()
    expect(container.querySelector("[data-no-shared-args]")).toBeNull()
    await fireEvent.click(getByLabelText("Policies.remove_requirement"))
    expect(changes.at(-1)).toEqual([])
  })

  it("says so when the mutators share no sent value", () => {
    const { container } = renderBuilder(["engagement_update", "engagement_delete"], [])
    expect(container.querySelector("[data-no-shared-args]")).not.toBeNull()
  })
})

describe("nameLabel", () => {
  it.each([
    ["association_type", "Association type"],
    ["org_unit_hierarchy", "Org unit hierarchy"],
    ["uuids", "UUIDs"],
    ["uuid", "UUID"],
    ["input.org_unit", "Org unit"],
  ])("shows %s as %s", (name, label) => {
    expect(nameLabel(name)).toBe(label)
  })
})
