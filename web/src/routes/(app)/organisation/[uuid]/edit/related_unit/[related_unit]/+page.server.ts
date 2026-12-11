import type { RelatedUnitUpdateInput } from "$lib/graphql/types"
import type { Actions, RequestEvent } from "@sveltejs/kit"

export const actions: Actions = {
  default: async ({
    request,
    params,
  }: RequestEvent): Promise<RelatedUnitUpdateInput> => {
    const data = await request.formData()
    const startDate = data.get("from") as string
    const endDate = data.get("to") as string | null

    // `user_key` is deliberately absent: it identifies the relation for the
    // integrations that create it, and is not something a user edits here.
    // MO leaves it untouched when the input omits it, so not sending it
    // preserves whatever the integration set.
    return {
      uuid: params.related_unit,
      validity: { from: startDate, ...(endDate && { to: endDate }) },
    }
  },
}
