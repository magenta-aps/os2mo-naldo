import { graphQLClient } from "$lib/http/client"
import { getClasses } from "$lib/http/getClasses"
import { byName } from "$lib/utils/sorting"
import { today } from "$lib/utils/date"
import { gql } from "graphql-request"
import { Temporal } from "temporal-polyfill"
import {
  PolicyPickerFacetsDocument,
  PolicyPickerItSystemsDocument,
  PolicyPickerNamesDocument,
} from "./query.generated"

gql`
  query PolicyPickerNames(
    $uuids: [UUID!]!
    $orgUnits: Boolean!
    $employees: Boolean!
    $classes: Boolean!
  ) {
    org_units(filter: { uuids: $uuids, from_date: null, to_date: null })
      @include(if: $orgUnits) {
      objects {
        uuid
        validities {
          name
          validity {
            from
          }
        }
      }
    }
    employees(filter: { uuids: $uuids, from_date: null, to_date: null })
      @include(if: $employees) {
      objects {
        uuid
        validities {
          name
          validity {
            from
          }
        }
      }
    }
    classes(filter: { uuids: $uuids, from_date: null, to_date: null })
      @include(if: $classes) {
      objects {
        uuid
        validities {
          name
          validity {
            from
          }
        }
      }
    }
  }

  query PolicyPickerFacets {
    facets {
      objects {
        uuid
        current {
          user_key
        }
      }
    }
  }

  query PolicyPickerItSystems($today: DateTime) {
    itsystems(filter: { from_date: $today }) {
      objects {
        uuid
        current(at: $today) {
          name
          user_key
        }
      }
    }
  }
`

// The facets whose classes a field holding a class takes, where they are not
// named like the field. Naldo reads only these facets, so the list is closed.
const CLASS_FACETS: Record<string, string[]> = {
  job_function: ["engagement_job_function"],
  title: ["engagement_job_function"],
  primary: ["primary_type"],
  hierarchy: ["org_unit_hierarchy"],
  // An address belongs to an employee or a unit, each with its own types
  address_type: ["employee_address_type", "org_unit_address_type"],
  // A class written, and its parent, are of any facet
  uuid: [],
  parent_uuid: [],
}

// The uuids MO takes: any 32 hex digits, grouped 8-4-4-4-12, whatever their
// version or variant, as its test and demo data have (`00000000-…-000000000001`)
export const isMoUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)

export type Picker =
  | { kind: "org-unit" }
  | { kind: "employee" }
  | { kind: "class"; facets: string[] }
  | { kind: "facet" }
  | { kind: "itsystem" }
  | { kind: "uuid" }

// How to pick the uuids of a collection's objects, reached through `field`
// (the field holding the filter they are in), if through any
export const pickerFor = (collection: string, field?: string): Picker => {
  if (collection === "OrganisationUnit") return { kind: "org-unit" }
  if (collection === "Employee") return { kind: "employee" }
  if (collection === "Facet") return { kind: "facet" }
  if (collection === "ITSystem") return { kind: "itsystem" }
  const facets = field ? CLASS_FACETS[field] ?? [field] : []
  if (collection === "Class" && facets.length) return { kind: "class", facets }
  // Without a picker in Naldo, or a class of no particular facet
  return { kind: "uuid" }
}

export type Option = {
  uuid: string
  name: string
  user_key: string
  // A class's, telling what its addresses hold, e.g. EMAIL
  scope?: string | null
}

// The objects a picker offers to choose from; none for a search or a paste.
// A policy is not dated: MO checks a condition against things as they are when
// it is used, so the choices are today's, not those of Naldo's chosen date.
export const fetchOptions = async (
  picker: Picker,
  signal?: AbortSignal
): Promise<Option[]> => {
  if (picker.kind === "class") {
    const facets = await getClasses(
      { currentDate: today(), orgUuid: null, facetUserKeys: picker.facets },
      signal
    )
    return facets
      .flatMap((facet) => facet.validities)
      .flatMap((validity) => validity.classes_responses.objects)
      .flatMap(({ uuid, current }) =>
        current
          ? [
              {
                uuid,
                name: current.name,
                user_key: current.user_key,
                scope: current.scope,
              },
            ]
          : []
      )
      .sort(byName)
  }
  if (picker.kind === "facet") {
    const res = await graphQLClient(signal).request(PolicyPickerFacetsDocument)
    return res.facets.objects
      .flatMap(({ uuid, current }) =>
        current ? [{ uuid, name: current.user_key, user_key: current.user_key }] : []
      )
      .sort(byName)
  }
  if (picker.kind === "itsystem") {
    const res = await graphQLClient(signal).request(PolicyPickerItSystemsDocument, {
      today: today(),
    })
    return res.itsystems.objects
      .flatMap(({ uuid, current }) =>
        current ? [{ uuid, name: current.name, user_key: current.user_key }] : []
      )
      .sort(byName)
  }
  return []
}

// The names of a collection's objects picked before, which a search or a paste
// has no list of: the latest each had, so a unit closed since still reads as
// itself. A uuid without one is shown as it is.
export const fetchNames = async (
  collection: string,
  uuids: string[],
  signal?: AbortSignal
): Promise<Record<string, string>> => {
  const named = {
    orgUnits: "OrganisationUnit",
    employees: "Employee",
    classes: "Class",
  }
  if (!uuids.length || !Object.values(named).includes(collection)) return {}
  const res = await graphQLClient(signal).request(PolicyPickerNamesDocument, {
    uuids,
    orgUnits: collection === named.orgUnits,
    employees: collection === named.employees,
    classes: collection === named.classes,
  })
  const found = res.org_units ?? res.employees ?? res.classes
  return Object.fromEntries(
    (found?.objects ?? []).flatMap(({ uuid, validities }) => {
      // By start, not by order: MO does not promise one. No start is the
      // earliest, valid since always.
      const latest = [...validities]
        .sort(({ validity: a }, { validity: b }) =>
          !a.from ? -1 : !b.from ? 1 : Temporal.ZonedDateTime.compare(a.from, b.from)
        )
        .at(-1)
      return latest ? [[uuid, latest.name]] : []
    })
  )
}
