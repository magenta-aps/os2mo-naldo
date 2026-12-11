import type { RelatedUnitTerminateInput } from "$lib/graphql/types"
import type { Actions, RequestEvent } from "@sveltejs/kit"

export const actions: Actions = {
  default: async ({
    request,
    params,
  }: RequestEvent): Promise<RelatedUnitTerminateInput> => {
    const data = await request.formData()
    const toDate = data.get("to") as string

    return {
      uuid: params.related_unit,
      to: toDate,
    }
  },
}
