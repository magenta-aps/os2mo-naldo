// @vitest-environment jsdom

import { fireEvent, render, waitFor, within } from "@testing-library/svelte"
import { get, readable } from "svelte/store"
import { describe, expect, it, vi } from "vitest"

vi.mock("$env/dynamic/public", () => ({ env: {} }))
vi.mock("$app/paths", () => ({ base: "" }))
vi.mock("$app/navigation", () => ({ goto: vi.fn() }))
// Translation keys, with their values, stand in for the translated text.
vi.mock("svelte-i18n", () => ({
  _: readable((key: string, options?: { values?: Record<string, unknown> }) =>
    options?.values ? `${key} ${JSON.stringify(options.values)}` : key
  ),
}))

// MO's answer to a condition that does not parse, as a real MO sent it
const MO_CEL_ERROR =
  "Variable '$state' got invalid value '{{ nope' at 'state.write_rules[0].condition'; Expected type 'CEL'. INVALID_ARGUMENT: ERROR: <input>:1:8: Syntax error: mismatched input '<EOF>' expecting ':'\n | {{ nope\n | .......^ [INVALID_ARGUMENT]"

// jsdom does not lay out, so it has no scrolling
Element.prototype.scrollIntoView = vi.fn()

const request = vi.fn()
vi.mock("$lib/http/client", () => ({
  graphQLClient: () => ({ request }),
}))

import PolicyForm from "$lib/components/admin/policies/PolicyForm.svelte"
import { error } from "$lib/stores/alert"
import { Collection, GraphQlVersion } from "$lib/graphql/types"
import { emptyDraft, newWriteGrant } from "$lib/utils/policies"

const draftWithCondition = (condition: string) => {
  const draft = emptyDraft("policy-1")
  draft.name = "Probe"
  draft.writes = [
    { ...newWriteGrant(Collection.Class), mutators: ["class_create"], condition },
  ]
  return draft
}

describe("PolicyForm", () => {
  it("shows MO's refusal of a condition under that condition", async () => {
    request.mockImplementation(async (document: unknown) => {
      // The fields of a collection load by introspection, as a plain string
      if (typeof document === "string") return { __type: { fields: [] } }
      throw Object.assign(new Error("GraphQL Error"), {
        response: { errors: [{ message: MO_CEL_ERROR }] },
      })
    })
    const { container } = render(PolicyForm, {
      // Passes the check in the browser, so only MO can refuse it
      draft: draftWithCondition('{"uuids": [token.uuid]}'),
      isCreate: true,
    })

    await fireEvent.submit(container.querySelector("form")!)
    await waitFor(() =>
      expect(
        container.querySelector('[data-grant="write"] pre')?.textContent
      ).toContain("Syntax error")
    )
    // And it stays, rather than being cleared by the save's own aftermath
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(container.querySelector('[data-grant="write"] pre')?.textContent).toContain(
      "Syntax error"
    )
    // Placed on its condition, so not in the error alert too
    expect(get(error).message).toBeFalsy()
  })

  it("shows an error it cannot place in the error alert", async () => {
    request.mockReset()
    error.clear()
    request.mockImplementation(async (document: unknown) => {
      if (typeof document === "string") return { __type: { fields: [] } }
      throw Object.assign(new Error("GraphQL Error"), {
        response: { errors: [{ message: "Something else broke" }] },
      })
    })
    const { container } = render(PolicyForm, {
      draft: draftWithCondition("true"),
      isCreate: true,
    })

    await fireEvent.submit(container.querySelector("form")!)
    await waitFor(() => expect(get(error).message).toBeTruthy())
    expect(container.querySelector('[data-grant="write"] pre')).toBeNull()
  })

  it("sends a condition with a typo to MO, which has the last word", async () => {
    request.mockReset()
    request.mockResolvedValue({ __type: { fields: [] } })
    const { container } = render(PolicyForm, {
      draft: draftWithCondition('{"uuids": [token.uuid]'),
      isCreate: true,
    })

    await fireEvent.submit(container.querySelector("form")!)
    const saves = () =>
      request.mock.calls.filter(([document]) => typeof document !== "string")
    await waitFor(() => expect(saves()).toHaveLength(1))
  })

  it("keeps Save disabled while a save runs", async () => {
    request.mockReset()
    request.mockImplementation((document: unknown) =>
      typeof document === "string"
        ? Promise.resolve({ __type: { fields: [] } })
        : new Promise(() => {})
    )
    const { container } = render(PolicyForm, {
      draft: draftWithCondition("true"),
      isCreate: true,
    })
    const save = container.querySelector<HTMLButtonElement>("button[type=submit]")!

    await fireEvent.submit(container.querySelector("form")!)
    await waitFor(() => expect(save.disabled).toBe(true))
  })

  it("lets Save be clicked again after MO refuses it", async () => {
    request.mockReset()
    request.mockImplementation(async (document: unknown) => {
      if (typeof document === "string") return { __type: { fields: [] } }
      throw Object.assign(new Error("GraphQL Error"), {
        response: { errors: [{ message: "Something else broke" }] },
      })
    })
    const { container } = render(PolicyForm, {
      draft: draftWithCondition("true"),
      isCreate: true,
    })
    const save = container.querySelector<HTMLButtonElement>("button[type=submit]")!

    await fireEvent.submit(container.querySelector("form")!)
    const saves = () =>
      request.mock.calls.filter(([document]) => typeof document !== "string")
    await waitFor(() => expect(saves()).toHaveLength(1))
    await waitFor(() => expect(save.disabled).toBe(false))
  })

  it("keeps a row the policy had when its last grant is removed", async () => {
    request.mockReset()
    request.mockResolvedValue({ __type: { fields: [] } })
    const { container } = render(PolicyForm, {
      draft: draftWithCondition("true"),
      isCreate: false,
    })
    const row = () => container.querySelector('details[data-group="Class"]')
    expect(row()?.querySelectorAll("[data-grant]")).toHaveLength(1)

    await fireEvent.click(
      row()!.querySelector<HTMLButtonElement>("[data-grant] button[aria-label]")!
    )
    await waitFor(() => expect(row()?.querySelectorAll("[data-grant]")).toHaveLength(0))
    expect(row()).not.toBeNull()
  })

  it("names the saved policy when deleting, not the edited name", async () => {
    request.mockReset()
    request.mockResolvedValue({ __type: { fields: [] } })
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false)
    const { container } = render(PolicyForm, {
      draft: draftWithCondition("true"),
      isCreate: false,
    })

    const name = container.querySelector<HTMLInputElement>("#name")!
    await fireEvent.input(name, { target: { value: "Probe v2" } })
    await fireEvent.click(
      within(container).getByRole("button", { name: /policies\.delete$/i })
    )
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('"name":"Probe"'))
    confirm.mockRestore()
  })

  it("adds a role on Enter, without saving the policy", async () => {
    request.mockReset()
    request.mockResolvedValue({ __type: { fields: [] } })
    const { container } = render(PolicyForm, {
      draft: draftWithCondition("true"),
      isCreate: true,
    })
    const role = container.querySelector<HTMLInputElement>("#policy-role")!

    await fireEvent.input(role, { target: { value: "auditor" } })
    await fireEvent.keyDown(role, { key: "Enter" })
    await waitFor(() =>
      expect(within(container).getByRole("list").textContent).toContain("auditor")
    )
    expect(role.value).toBe("")
    expect(
      request.mock.calls.filter(([document]) => typeof document !== "string")
    ).toEqual([])
  })

  it("marks a grant of another GraphQL version, and saves it in the editor's", async () => {
    request.mockReset()
    request.mockResolvedValue({ __type: { fields: [] } })
    const draft = draftWithCondition("true")
    draft.writes[0].graphql_version = GraphQlVersion.Version_27
    const { container } = render(PolicyForm, { draft, isCreate: false })
    const grant = container.querySelector('[data-grant="write"]')!

    expect(grant.querySelector("[data-version]")?.textContent).toBe("VERSION_27")
    expect(grant.querySelector("[data-other-version]")).not.toBeNull()

    await fireEvent.click(
      within(grant as HTMLElement).getByRole("button", {
        name: /policies\.use_version/i,
      })
    )
    expect(grant.querySelector("[data-version]")?.textContent).toBe("VERSION_29")
    expect(grant.querySelector("[data-other-version]")).toBeNull()

    await fireEvent.submit(container.querySelector("form")!)
    const saves = () =>
      request.mock.calls.filter(([document]) => typeof document !== "string")
    await waitFor(() => expect(saves()).toHaveLength(1))
    expect(saves()[0][1].state.write_rules).toEqual([
      expect.objectContaining({ graphql_version: GraphQlVersion.Version_29 }),
    ])
  })
})
