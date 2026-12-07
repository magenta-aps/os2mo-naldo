// @vitest-environment jsdom

import { cleanup, fireEvent, render, waitFor } from "@testing-library/svelte"
import { readable } from "svelte/store"
import { Temporal } from "temporal-polyfill"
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

// Declared before the mocks below, which vitest moves to the top
const { request, getClasses } = vi.hoisted(() => ({
  request: vi.fn(),
  getClasses: vi.fn(),
}))
vi.mock("$lib/http/client", () => ({
  graphQLClient: () => ({ request }),
}))
vi.mock("$lib/http/getClasses", () => ({ getClasses }))
vi.mock(
  "$lib/components/search/Search.svelte",
  () => import("./stubs/SearchStub.svelte")
)

import RequirementList from "$lib/components/admin/policies/conditions/RequirementList.svelte"
import WriteConditionBuilder from "$lib/components/admin/policies/conditions/WriteConditionBuilder.svelte"
import UuidValues from "$lib/components/admin/policies/conditions/UuidValues.svelte"
import {
  isMoUuid,
  pickerFor,
  type Picker,
} from "$lib/components/admin/policies/conditions/pickers"
import { today } from "$lib/utils/date"
import type { Requirement } from "$lib/utils/policyConditions"
import { searchPick } from "./stubs/searchPick"

const FORMAND = "11111111-1111-1111-1111-111111111111"
const NAESTFORMAND = "22222222-2222-2222-2222-222222222222"
const KOLDING = "33333333-3333-3333-3333-333333333333"

afterEach(() => {
  cleanup()
  request.mockReset()
  getClasses.mockReset()
})

describe("pickerFor", () => {
  it.each([
    ["OrganisationUnit", undefined, { kind: "org-unit" }],
    ["Employee", "employee", { kind: "employee" }],
    ["Facet", "facet", { kind: "facet" }],
    ["ITSystem", "itsystem", { kind: "itsystem" }],
    ["Class", "association_type", { kind: "class", facets: ["association_type"] }],
    ["Class", "job_function", { kind: "class", facets: ["engagement_job_function"] }],
    [
      "Class",
      "address_type",
      { kind: "class", facets: ["employee_address_type", "org_unit_address_type"] },
    ],
    // A class reached through no field is of no particular facet, nor is a
    // class written or its parent
    ["Class", undefined, { kind: "uuid" }],
    ["Class", "uuid", { kind: "uuid" }],
    ["Class", "parent_uuid", { kind: "uuid" }],
    ["Engagement", "engagement", { kind: "uuid" }],
  ])("picks %s through %s with %j", (collection, field, picker) => {
    expect(pickerFor(collection, field)).toEqual(picker)
  })
})

describe("isMoUuid", () => {
  it.each([
    // MO's test and demo data, which a strict RFC check would refuse
    ["00000000-0000-0000-0000-000000000001", true],
    ["33333333-3333-3333-3333-333333333333", true],
    ["F81D4FAE-7DEC-11D0-A765-00A0C91E6BF6", true],
    ["Formand", false],
    ["00000000-0000-0000-0000-00000000000", false],
    ["0000000000000000000000000000000000001", false],
  ])("takes %s: %s", (value, valid) => {
    expect(isMoUuid(value)).toBe(valid)
  })
})

// The facets with classes `getClasses` answers with
// A user key is the name, unless given
const facetsWith = (
  classes: { uuid: string; name: string; user_key?: string; scope?: string | null }[]
) => [
  {
    validities: [
      {
        classes_responses: {
          objects: classes.map(({ uuid, name, user_key, scope }) => ({
            uuid,
            current: { name, user_key: user_key ?? name, scope },
          })),
        },
      },
    ],
  },
]

// MO's answer to the lookup of names in one collection, under its key
// (`org_units`, `employees`, `classes`): each object with its names over time,
// in any order, as MO promises none
const namesOf = (
  key: "org_units" | "employees" | "classes",
  objects: { uuid: string; names: [string | null, string][] }[] = []
) => ({
  [key]: {
    objects: objects.map(({ uuid, names }) => ({
      uuid,
      validities: names.map(([from, name]) => ({
        name,
        validity: {
          from: from && Temporal.ZonedDateTime.from(`${from}T00:00[Europe/Copenhagen]`),
        },
      })),
    })),
  },
})

const renderValues = (picker: Picker, values: string[], collection = "Class") => {
  const changes: string[][] = []
  const result = render(UuidValues, {
    props: { id: "test", collection, picker, values },
  })
  result.component.$on("change", (e: CustomEvent<string[]>) => changes.push(e.detail))
  return { ...result, changes }
}

describe("UuidValues", () => {
  it("picks a class of the field's facets, by name", async () => {
    request.mockResolvedValue(namesOf("classes"))
    getClasses.mockResolvedValue(
      facetsWith([
        { uuid: NAESTFORMAND, name: "Næstformand" },
        { uuid: FORMAND, name: "Formand" },
      ])
    )
    const { container, changes } = renderValues(
      { kind: "class", facets: ["association_type"] },
      []
    )
    await waitFor(() =>
      expect(getClasses).toHaveBeenCalledWith(
        expect.objectContaining({ facetUserKeys: ["association_type"] }),
        expect.anything()
      )
    )
    const select = container.querySelector("select") as HTMLSelectElement
    await waitFor(() => expect(select.options.length).toBe(3))
    // Sorted by name, after the prompt
    expect([...select.options].slice(1).map((option) => option.text)).toEqual([
      "Formand",
      "Næstformand",
    ])
    await fireEvent.change(select, { target: { value: FORMAND } })
    expect(changes.at(-1)).toEqual([FORMAND])
  })

  it("shows a picked class by its name, and no longer offers it", async () => {
    request.mockResolvedValue(namesOf("classes"))
    getClasses.mockResolvedValue(facetsWith([{ uuid: FORMAND, name: "Formand" }]))
    const { container, findByText } = renderValues(
      { kind: "class", facets: ["association_type"] },
      [FORMAND]
    )
    expect(await findByText("Formand")).toBeTruthy()
    const select = container.querySelector("select") as HTMLSelectElement
    expect([...select.options].map((option) => option.value)).toEqual([""])
  })

  it("names a uuid picked before by its latest name, whatever its date", async () => {
    request.mockResolvedValue(
      namesOf("org_units", [
        {
          uuid: KOLDING,
          names: [
            ["2024-01-01", "Kolding Kommune"],
            // Valid since always
            [null, "Kolding Amt"],
            ["2019-01-01", "Kolding Byråd"],
          ],
        },
      ])
    )
    const { findByText } = renderValues(
      { kind: "org-unit" },
      [KOLDING],
      "OrganisationUnit"
    )
    expect(await findByText("Kolding Kommune")).toBeTruthy()
    // Only the block's own collection is asked for
    expect(request).toHaveBeenCalledWith(expect.anything(), {
      uuids: [KOLDING],
      orgUnits: true,
      employees: false,
      classes: false,
    })
  })

  it("takes a pasted uuid next to a picker, for what it does not offer", async () => {
    request.mockResolvedValue(namesOf("classes"))
    getClasses.mockResolvedValue(facetsWith([]))
    const { container, changes } = renderValues(
      { kind: "class", facets: ["parent"] },
      []
    )
    expect(container.querySelector("select")).not.toBeNull()
    const input = container.querySelector("input") as HTMLInputElement
    await fireEvent.input(input, { target: { value: FORMAND } })
    await fireEvent.keyDown(input, { key: "Enter" })
    expect(changes.at(-1)).toEqual([FORMAND])
  })

  it("shows a uuid MO has no name for as it is, once MO says so", async () => {
    let answer: (names: unknown) => void = () => {}
    request.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const { container } = renderValues({ kind: "uuid" }, [KOLDING])
    const chip = () => container.querySelector(`[data-value="${KOLDING}"]`)
    // Not the uuid while asking, which the name would replace a moment later
    await waitFor(() => expect(request).toHaveBeenCalled())
    expect(chip()?.textContent?.trim()).toBe("…")
    answer(namesOf("classes"))
    await waitFor(() => expect(chip()?.textContent).toContain(KOLDING))
  })

  it("takes a pasted uuid where Naldo has no picker", async () => {
    request.mockResolvedValue(namesOf("classes"))
    const { container, changes } = renderValues({ kind: "uuid" }, [])
    const input = container.querySelector("input") as HTMLInputElement
    await fireEvent.input(input, { target: { value: KOLDING } })
    await fireEvent.keyDown(input, { key: "Enter" })
    expect(changes.at(-1)).toEqual([KOLDING])
  })

  it.each([
    ["org-unit", "org_units", "Kolding Kommune"],
    ["employee", "employees", "Bruce Lee"],
  ] as const)(
    "finds by %s search, and clears it for the next",
    async (kind, key, name) => {
      request.mockResolvedValue(namesOf(key))
      searchPick.uuid = KOLDING
      searchPick.name = name
      const { component, container, changes, findByText } = renderValues(
        { kind },
        [],
        kind === "org-unit" ? "OrganisationUnit" : "Employee"
      )
      const search = container.querySelector(`[data-search="${kind}"]`) as HTMLElement
      // Found as of today, as MO checks a condition then, not Naldo's chosen date
      expect(search.dataset.at).toBe(today().toString())
      await fireEvent.click(search)
      expect(changes.at(-1)).toEqual([KOLDING])
      // What it found is no longer in the search, which is ready for the next
      expect(search.textContent?.trim()).toBe("")
      // Passed back as the parent would, the pick shows by the name it was
      // found by, without a lookup, which finds nothing here
      await component.$set({ values: [KOLDING] })
      expect(await findByText(name)).toBeTruthy()
    }
  )

  it("says so when the choices cannot be loaded", async () => {
    request.mockResolvedValue(namesOf("classes"))
    getClasses.mockRejectedValue(new Error("MO is down"))
    const { findByText } = renderValues(
      { kind: "class", facets: ["association_type"] },
      []
    )
    expect(await findByText("Policies.options_failed")).toBeTruthy()
  })
})

describe("RequirementList", () => {
  it("loads a picker's choices once while the block changes", async () => {
    request.mockResolvedValue(namesOf("classes"))
    getClasses.mockResolvedValue(facetsWith([{ uuid: FORMAND, name: "Formand" }]))
    const requirements: Requirement[] = [
      { field: "uuids", values: [] },
      { field: "name", values: [] },
    ]
    const { component } = render(RequirementList, {
      props: { id: "test", collection: "Class", via: "association_type", requirements },
    })
    // Once for each line with a list
    await waitFor(() => expect(getClasses).toHaveBeenCalledTimes(2))
    // A change elsewhere in the block, passed back as a parent would
    await component.$set({
      requirements: [requirements[0], { field: "name", values: ["Formand"] }],
    })
    await component.$set({
      requirements: [
        requirements[0],
        { field: "name", values: ["Formand", "Næstformand"] },
      ],
    })
    expect(getClasses).toHaveBeenCalledTimes(2)
  })

  it("picks a user key from the field's facets' classes, or takes one typed", async () => {
    getClasses.mockResolvedValue(
      facetsWith([
        { uuid: FORMAND, name: "Formand", user_key: "formand" },
        // The same user key in another of the facets, offered once
        { uuid: NAESTFORMAND, name: "Formand (gammel)", user_key: "formand" },
        { uuid: KOLDING, name: "Medlem" },
      ])
    )
    const changes: Requirement[][] = []
    const { component, container } = render(RequirementList, {
      props: {
        id: "test",
        collection: "Class",
        via: "association_type",
        requirements: [{ field: "user_keys", values: [] }],
      },
    })
    component.$on("change", (e: CustomEvent<Requirement[]>) => changes.push(e.detail))
    const select = container.querySelector("#test-0-values-choice") as HTMLSelectElement
    await waitFor(() => expect(select.options.length).toBe(3))
    expect(
      [...select.options].slice(1).map((option) => [option.value, option.text.trim()])
    ).toEqual([
      ["formand", "Formand (formand)"],
      ["Medlem", "Medlem"],
    ])
    await fireEvent.change(select, { target: { value: "formand" } })
    expect(changes.at(-1)).toEqual([{ field: "user_keys", values: ["formand"] }])
    // Typed, for one no list has
    expect(container.querySelector("input#test-0-values")).not.toBeNull()
  })

  it.each([
    ["name", ["Formand", "Medlem"]],
    // Each once, and none for a class without
    ["scope", ["EMAIL", "TEXT"]],
  ])("picks a %s from the field's facets' classes", async (field, expected) => {
    getClasses.mockResolvedValue(
      facetsWith(
        [
          { uuid: FORMAND, name: "Formand", scope: "TEXT" },
          { uuid: NAESTFORMAND, name: "Medlem", scope: "TEXT" },
          { uuid: KOLDING, name: "Formand", scope: "EMAIL" },
          { uuid: "44444444-4444-4444-4444-444444444444", name: "Gæst", scope: null },
        ].slice(0, field === "name" ? 3 : 4)
      )
    )
    const { container } = render(RequirementList, {
      props: {
        id: "test",
        collection: "Class",
        via: "address_type",
        requirements: [{ field, values: [] }],
      },
    })
    const select = container.querySelector("#test-0-values-choice") as HTMLSelectElement
    await waitFor(() => expect(select.options.length).toBe(expected.length + 1))
    expect([...select.options].slice(1).map((option) => option.value)).toEqual(expected)
  })

  it("takes only typed user keys where there is no list", async () => {
    const { container } = render(RequirementList, {
      props: {
        id: "test",
        collection: "Class",
        requirements: [{ field: "user_keys", values: [] }],
      },
    })
    expect(container.querySelector("select#test-0-values-choice")).toBeNull()
    expect(container.querySelector("input#test-0-values")).not.toBeNull()
    expect(getClasses).not.toHaveBeenCalled()
  })
})

describe("WriteConditionBuilder", () => {
  it("picks a sent class's user key from the facet named like it", async () => {
    getClasses.mockResolvedValue(facetsWith([{ uuid: FORMAND, name: "Ansat" }]))
    const { container } = render(WriteConditionBuilder, {
      props: {
        id: "test",
        mutators: ["engagement_create"],
        condition: [
          {
            path: "input.engagement_type",
            requirements: [{ field: "user_keys", values: [] }],
          },
        ],
      },
    })
    const select = container.querySelector(
      "#test-0-0-values-choice"
    ) as HTMLSelectElement
    await waitFor(() => expect(select.options.length).toBe(2))
    expect(select.options[1].value).toBe("Ansat")
    expect(getClasses).toHaveBeenCalledWith(
      expect.objectContaining({ facetUserKeys: ["engagement_type"] }),
      expect.anything()
    )
  })
})
