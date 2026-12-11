import type { RelatedUnitCreateInput } from "$lib/graphql/types"
import type { Actions, RequestEvent } from "@sveltejs/kit"

export const actions: Actions = {
  default: async ({
    request,
    params,
  }: RequestEvent): Promise<RelatedUnitCreateInput> => {
    const data = await request.formData()
    const relatedUnit = data.get("related-unit") as string
    const startDate = data.get("from") as string
    const endDate = data.get("to") as string | null

    // Neither unit comes before the other, so which is `a` and which is `b` is
    // arbitrary. The origin is `a` only because it comes from the URL.
    return {
      org_unit_a: params.uuid,
      org_unit_b: relatedUnit,
      validity: { from: startDate, ...(endDate && { to: endDate }) },
    }
  },
}
