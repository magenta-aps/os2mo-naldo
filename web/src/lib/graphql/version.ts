import { GraphQlVersion } from "$lib/graphql/types"

// The schema version the frontend speaks. codegen.yml, the e2e helpers and the
// e2e seed name it too, as they cannot import it.
export const GRAPHQL_VERSION = 29

// The same version as MO names it, e.g. in the rules of a policy
export const GRAPHQL_VERSION_NAME = GraphQlVersion[`Version_${GRAPHQL_VERSION}`]
