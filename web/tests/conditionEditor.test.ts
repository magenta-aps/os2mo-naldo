// @vitest-environment jsdom

import { act, cleanup, fireEvent, render } from "@testing-library/svelte"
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

import ConditionEditor from "$lib/components/admin/policies/ConditionEditor.svelte"
import { writeReadCondition, writeWriteCondition } from "$lib/utils/policyConditions"

const X = "11111111-1111-1111-1111-111111111111"

afterEach(cleanup)

type Props = {
  kind: "read" | "write"
  value: string
  collection?: string
  mutators?: string[]
  disabled?: boolean
  missing?: boolean
  version?: string
}

// The conditions each change sends, newest last
const renderEditor = (props: Props) => {
  const changes: string[] = []
  const result = render(ConditionEditor, { props: { id: "test", ...props } })
  result.component.$on("change", (e: CustomEvent<string>) => changes.push(e.detail))
  const mode = () =>
    result.container
      .querySelector("[data-condition-mode]")
      ?.getAttribute("data-condition-mode")
  const radio = (option: string) =>
    result.container.querySelector(`input[value="${option}"]`) as HTMLInputElement
  return { ...result, changes, mode, radio }
}

const formand = writeReadCondition("Association", [
  {
    field: "association_type",
    requirements: [{ field: "user_keys", values: ["Formand"] }],
  },
])
const inTree = writeWriteCondition("engagement_create", [
  {
    path: "input.org_unit",
    requirements: [
      { field: "ancestor", requirements: [{ field: "uuids", values: [X] }] },
    ],
  },
])

describe("ConditionEditor", () => {
  describe("opens a condition", () => {
    it.each([
      [
        "true as always",
        { kind: "read", collection: "Association", value: "true" },
        "always",
      ],
      [
        "a filter simple mode writes as only when",
        { kind: "read", collection: "Association", value: formand },
        "only_when",
      ],
      [
        "a write condition simple mode writes as only when",
        { kind: "write", mutators: ["engagement_create"], value: inTree },
        "only_when",
      ],
      [
        "anything else as advanced",
        { kind: "read", collection: "Association", value: '{"uuids": [token.uuid]}' },
        "advanced",
      ],
      [
        "false as advanced",
        { kind: "write", mutators: ["engagement_create"], value: "false" },
        "advanced",
      ],
    ] as [string, Props, string][])("%s", (_, props, expected) => {
      const { mode, container } = renderEditor(props)
      expect(mode()).toBe(expected)
      // The CEL editor shows only in advanced
      expect(container.querySelector("textarea") !== null).toBe(expected === "advanced")
    })

    it.each([
      // Match everything
      ["{}", "Association"],
      ["{ }", "Association"],
      ["{\n}", "Association"],
      ['{"association_type": {}}', "Association"],
      // Matches nothing
      ['{"association_type": {"user_keys": []}}', "Association"],
    ])("an unfinished filter as advanced: %j", (value, collection) => {
      const { mode, container } = renderEditor({ kind: "read", collection, value })
      expect(mode()).toBe("advanced")
      expect((container.querySelector("textarea") as HTMLTextAreaElement).value).toBe(
        value
      )
    })

    it("a write condition requiring nothing of a sent value as advanced", () => {
      // Any org unit there is
      const value = writeWriteCondition("engagement_create", [
        { path: "input.org_unit", requirements: [] },
      ])
      const { mode } = renderEditor({
        kind: "write",
        mutators: ["engagement_create"],
        value,
      })
      expect(mode()).toBe("advanced")
    })

    it.each([
      [["engagement_update", "engagement_delete"]],
      [["engagement_delete", "engagement_update"]],
    ])(
      "a write condition as only when, whichever mutator comes first: %j",
      (mutators) => {
        // A delete is sent no org unit, which the builder then flags
        const { mode, container } = renderEditor({
          kind: "write",
          mutators,
          value: inTree,
        })
        expect(mode()).toBe("only_when")
        expect(container.querySelector("[data-not-shared]")).not.toBeNull()
      }
    )

    it("changes nothing by opening it", () => {
      // Spaced unlike the writer's text, which a rewrite would change
      const { changes } = renderEditor({
        kind: "read",
        collection: "Association",
        value: formand.replace(/\s+/g, " "),
      })
      expect(changes).toEqual([])
    })
  })

  describe("a condition of another GraphQL version", () => {
    it("opens as CEL, with only when not offered", () => {
      const { mode, radio } = renderEditor({
        kind: "read",
        collection: "Association",
        value: formand,
        version: "VERSION_27",
      })
      expect(mode()).toBe("advanced")
      expect(radio("only_when").disabled).toBe(true)
      // Always is true, which gives no filter to read in any version
      expect(radio("always").disabled).toBe(false)
    })

    it("offers only when once it is in the editor's version", async () => {
      const { radio, component } = renderEditor({
        kind: "read",
        collection: "Association",
        value: formand,
        version: "VERSION_27",
      })
      await act(() => component.$set({ version: "VERSION_29" }))
      expect(radio("only_when").disabled).toBe(false)
    })
  })

  describe("switching", () => {
    it("writes true for always", async () => {
      const { radio, changes, mode } = renderEditor({
        kind: "read",
        collection: "Association",
        value: formand,
      })
      await fireEvent.change(radio("always"))
      expect(changes.at(-1)).toBe("true")
      expect(mode()).toBe("always")
    })

    it("brings back the CEL always replaced", async () => {
      const cel = '{"uuids": [token.uuid]}'
      const { radio, changes, container, component } = renderEditor({
        kind: "read",
        collection: "Association",
        value: cel,
      })
      await fireEvent.change(radio("always"))
      await component.$set({ value: "true" })
      await fireEvent.change(radio("advanced"))
      expect(changes).toEqual(["true", cel])
      await component.$set({ value: cel })
      expect((container.querySelector("textarea") as HTMLTextAreaElement).value).toBe(
        cel
      )
    })

    it("brings back what was built before always", async () => {
      const { radio, changes, component } = renderEditor({
        kind: "read",
        collection: "Association",
        value: formand,
      })
      await fireEvent.change(radio("always"))
      await component.$set({ value: "true" })
      await fireEvent.change(radio("only_when"))
      expect(changes).toEqual(["true", formand])
    })

    it("builds from what was edited in advanced before always", async () => {
      const naestformand = formand.replace("Formand", "Næstformand")
      const { radio, changes, container, component } = renderEditor({
        kind: "read",
        collection: "Association",
        value: formand,
      })
      await fireEvent.change(radio("advanced"))
      const textarea = container.querySelector("textarea") as HTMLTextAreaElement
      await fireEvent.input(textarea, { target: { value: naestformand } })
      await component.$set({ value: naestformand })
      await fireEvent.change(radio("always"))
      await component.$set({ value: "true" })
      await fireEvent.change(radio("only_when"))
      expect(changes).toEqual([naestformand, "true", naestformand])
      expect(container.querySelector('[data-value="Næstformand"]')).not.toBeNull()
    })

    it("writes no condition for an empty only when, never one granting all", async () => {
      const { radio, changes, mode } = renderEditor({
        kind: "read",
        collection: "Association",
        value: "true",
      })
      await fireEvent.change(radio("only_when"))
      expect(changes.at(-1)).toBe("")
      expect(mode()).toBe("only_when")
    })

    it("writes no condition once a requirement is left without values", async () => {
      const { container, changes } = renderEditor({
        kind: "read",
        collection: "Association",
        value: formand,
        missing: true,
      })
      const remove = container.querySelector(
        '[data-value="Formand"] button'
      ) as HTMLButtonElement
      await fireEvent.click(remove)
      expect(changes).toEqual([""])
      // Unfinished, rather than missing
      expect(container.querySelector("[data-missing]")?.textContent?.trim()).toBe(
        "Policies.unfinished"
      )
    })

    it("keeps the text when going advanced", async () => {
      const { radio, changes, container } = renderEditor({
        kind: "read",
        collection: "Association",
        value: formand,
      })
      await fireEvent.change(radio("advanced"))
      expect(changes).toEqual([])
      expect((container.querySelector("textarea") as HTMLTextAreaElement).value).toBe(
        formand
      )
    })

    it("goes simple from advanced only with what simple mode writes", async () => {
      const unreadable = renderEditor({
        kind: "read",
        collection: "Association",
        value: '{"uuids": [token.uuid]}',
      })
      expect(unreadable.radio("only_when").disabled).toBe(true)
      expect(unreadable.container.querySelector("[data-not-simple]")).not.toBeNull()
      cleanup()

      const readable = renderEditor({
        kind: "read",
        collection: "Association",
        value: formand,
      })
      await fireEvent.change(readable.radio("advanced"))
      await fireEvent.change(readable.radio("only_when"))
      expect(readable.mode()).toBe("only_when")
      expect(readable.changes).toEqual([])
    })

    it("offers no only when where simple mode has nothing to build from", () => {
      const noFilter = renderEditor({
        kind: "read",
        collection: "Organisation",
        value: "true",
      })
      expect(noFilter.radio("only_when").disabled).toBe(true)
      cleanup()
      const noShared = renderEditor({
        kind: "write",
        mutators: ["engagement_update", "engagement_delete"],
        value: "true",
      })
      expect(noShared.radio("only_when").disabled).toBe(true)
    })

    it("disables every mode when disabled", () => {
      const { radio } = renderEditor({
        kind: "read",
        collection: "Association",
        value: "true",
        disabled: true,
      })
      for (const option of ["always", "only_when", "advanced"])
        expect(radio(option).disabled).toBe(true)
    })
  })

  describe("a write grant's mutators", () => {
    it("writes no condition once a mutator lacks a sent value it requires", async () => {
      const { component, changes, container } = renderEditor({
        kind: "write",
        mutators: ["engagement_create"],
        value: inTree,
      })
      expect(changes).toEqual([])
      await component.$set({ mutators: ["engagement_create", "engagement_delete"] })
      expect(changes.at(-1)).toBe("")
      expect(container.querySelector("[data-not-shared]")).not.toBeNull()
    })

    it("offers only when once the mutators send what an advanced condition reads", async () => {
      const { component, radio } = renderEditor({
        kind: "write",
        mutators: ["engagement_terminate"],
        value: inTree,
      })
      // A terminate sends no org unit
      expect(radio("only_when").disabled).toBe(true)
      await component.$set({ mutators: ["engagement_update"] })
      expect(radio("only_when").disabled).toBe(false)
    })

    it("keeps the condition while all of them send the value", async () => {
      const { component, changes } = renderEditor({
        kind: "write",
        mutators: ["engagement_create"],
        value: inTree,
      })
      await component.$set({ mutators: ["engagement_create", "engagement_update"] })
      expect(changes).toEqual([])
    })

    it("keeps a check one of them is not sent when switching modes", async () => {
      // A delete is sent no org unit; the builder flags the check, but only
      // changing it or the mutators rewrites the condition
      const { radio, changes, component } = renderEditor({
        kind: "write",
        mutators: ["engagement_update", "engagement_delete"],
        value: inTree,
      })
      await fireEvent.change(radio("advanced"))
      await fireEvent.change(radio("only_when"))
      expect(changes).toEqual([])
      await fireEvent.change(radio("always"))
      await component.$set({ value: "true" })
      await fireEvent.change(radio("only_when"))
      expect(changes).toEqual(["true", inTree])
    })
  })
})
