import { capital } from "$lib/utils/helpers"

// Naldo's form controls (Input, Select, Search) are 2rem high, base size,
// normal weight and slightly rounded; daisyUI's small ones are none of these,
// and the builder's lines put both side by side
export const selectClass = "select select-sm h-8 rounded text-base font-normal"
export const inputClass = "input input-sm h-8 rounded text-base font-normal"
// The words between the controls, centred on a control's height
export const wordClass = "text-sm leading-8 whitespace-nowrap"
export const iconButtonClass = "btn btn-ghost btn-sm btn-square shrink-0"

// MO's name of a filter field or a sent value, as words: `org_unit_hierarchy`
// as "Org unit hierarchy", `input.org_unit` as "Org unit"
export const nameLabel = (name: string) =>
  capital(
    (name.split(".").at(-1) ?? name)
      .replaceAll("_", " ")
      .replace(/\buuid(s?)\b/g, "UUID$1")
  )
