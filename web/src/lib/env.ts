import { env as dynamicEnv } from "$env/dynamic/public"

export const bool = (value: string | undefined, defaultValue = false): boolean => {
  if (!value) return defaultValue
  if (value === "true") return true
  if (value === "false") return false
  throw new Error(`Invalid boolean env var: "${value}". Must be "true" or "false"`)
}

export type Environment = "dev" | "test" | "prod"
const VALID_ENVIRONMENTS: Environment[] = ["dev", "test", "prod"]

export const environment = (
  value: string | undefined,
  defaultValue: Environment = "dev"
): Environment => {
  if (!value) return defaultValue
  if (VALID_ENVIRONMENTS.includes(value as Environment)) return value as Environment
  throw new Error(
    `Invalid PUBLIC_ENVIRONMENT: "${value}". Must be one of: ${VALID_ENVIRONMENTS.join(
      ", "
    )}`
  )
}

export const json = <T>(value: string | undefined, defaultValue: T): T => {
  if (!value) return defaultValue
  try {
    return JSON.parse(value) as T
  } catch (err) {
    throw new Error(`Invalid JSON in env var: "${value}"`)
  }
}

export const env = {
  // lists
  PUBLIC_NAVLINKS: json<{ href: string; text: string }[]>(
    dynamicEnv["PUBLIC_NAVLINKS"],
    []
  ),
  PUBLIC_SUBSTITUTE_ROLES: json<string[]>(dynamicEnv["PUBLIC_SUBSTITUTE_ROLES"], []), // strings
  PUBLIC_BASE_URL: dynamicEnv["PUBLIC_BASE_URL"] ?? "http://localhost:5000",
  PUBLIC_PRIMARY_CLASS_USER_KEY:
    dynamicEnv["PUBLIC_PRIMARY_CLASS_USER_KEY"] ?? "primary",
  PUBLIC_COMMIT_TAG: dynamicEnv["PUBLIC_COMMIT_TAG"] ?? "HEAD",
  // KDS asks every client to send this shared token until Adressevælger
  // gets per-user tokens.
  PUBLIC_ADRESSEVAELGER_TOKEN:
    dynamicEnv["PUBLIC_ADRESSEVAELGER_TOKEN"] ?? "adressevaelger123",

  // Keycloak config. When URL/realm/client are unset, the app starts with no
  // authentication.
  PUBLIC_KEYCLOAK_URL: dynamicEnv["PUBLIC_KEYCLOAK_URL"] ?? "",
  PUBLIC_KEYCLOAK_REALM: dynamicEnv["PUBLIC_KEYCLOAK_REALM"] ?? "",
  PUBLIC_KEYCLOAK_CLIENT_ID: dynamicEnv["PUBLIC_KEYCLOAK_CLIENT_ID"] ?? "",

  // booleans
  PUBLIC_DAR_ACCESS_ADDRESSES: bool(dynamicEnv["PUBLIC_DAR_ACCESS_ADDRESSES"], true),
  PUBLIC_DOCS_LINK: bool(dynamicEnv["PUBLIC_DOCS_LINK"], true),
  PUBLIC_INHERIT_MANAGER: bool(dynamicEnv["PUBLIC_INHERIT_MANAGER"], true),
  // Consider default false cpr_number maybe?
  PUBLIC_SHOW_CPR_NUMBER: bool(dynamicEnv["PUBLIC_SHOW_CPR_NUMBER"], true),
  PUBLIC_SHOW_ORG_UNIT_LEVEL: bool(dynamicEnv["PUBLIC_SHOW_ORG_UNIT_LEVEL"], true),

  PUBLIC_SHOW_TIME_PLANNING: bool(dynamicEnv["PUBLIC_SHOW_TIME_PLANNING"]),
  PUBLIC_SHOW_KLE: bool(dynamicEnv["PUBLIC_SHOW_KLE"]),
  PUBLIC_SHOW_PRIMARY_ENGAGEMENT: bool(dynamicEnv["PUBLIC_SHOW_PRIMARY_ENGAGEMENT"]),
  PUBLIC_SHOW_PRIMARY_ASSOCIATION: bool(dynamicEnv["PUBLIC_SHOW_PRIMARY_ASSOCIATION"]),
  PUBLIC_SHOW_PRIMARY_MANAGER: bool(dynamicEnv["PUBLIC_SHOW_PRIMARY_MANAGER"]),
  PUBLIC_SHOW_IT_ASSOCIATIONS_TAB: bool(dynamicEnv["PUBLIC_SHOW_IT_ASSOCIATIONS_TAB"]),
  PUBLIC_DISABLE_IT_USER_EDIT_FORM: bool(
    dynamicEnv["PUBLIC_DISABLE_IT_USER_EDIT_FORM"]
  ),
  PUBLIC_SHOW_ADMIN_PANEL: bool(dynamicEnv["PUBLIC_SHOW_ADMIN_PANEL"]),
  PUBLIC_SHOW_INSIGHTS: bool(dynamicEnv["PUBLIC_SHOW_INSIGHTS"]),
  PUBLIC_SHOW_ROLEBINDINGS: bool(dynamicEnv["PUBLIC_SHOW_ROLEBINDINGS"]),
  PUBLIC_SEARCH_INFINITY: bool(dynamicEnv["PUBLIC_SEARCH_INFINITY"]),
  PUBLIC_ONBOARDING_LINK: bool(dynamicEnv["PUBLIC_ONBOARDING_LINK"]),
  PUBLIC_SHOW_SD_CODE_IN_TREES: bool(dynamicEnv["PUBLIC_SHOW_SD_CODE_IN_TREES"]),
  PUBLIC_SHOW_JOB_FUNCTION_USER_KEY: bool(
    dynamicEnv["PUBLIC_SHOW_JOB_FUNCTION_USER_KEY"]
  ),
  PUBLIC_SHOW_EXTENSION_1: bool(dynamicEnv["PUBLIC_SHOW_EXTENSION_1"]),
  PUBLIC_SHOW_EXTENSION_4: bool(dynamicEnv["PUBLIC_SHOW_EXTENSION_4"]),
  PUBLIC_SHOW_ITUSER_CONNECTIONS: bool(dynamicEnv["PUBLIC_SHOW_ITUSER_CONNECTIONS"]),
  PUBLIC_ENABLE_CONFEDERATIONS: bool(dynamicEnv["PUBLIC_ENABLE_CONFEDERATIONS"]),
  PUBLIC_ENABLE_CLASS_TERMINATION: bool(dynamicEnv["PUBLIC_ENABLE_CLASS_TERMINATION"]),
  PUBLIC_ENABLE_ROLE_AUTOMATION: bool(dynamicEnv["PUBLIC_ENABLE_ROLE_AUTOMATION"]),
  PUBLIC_SKATTESTYRELSEN_USERFLOW: bool(dynamicEnv["PUBLIC_SKATTESTYRELSEN_USERFLOW"]),
  PUBLIC_ENABLE_SP: bool(dynamicEnv["PUBLIC_ENABLE_SP"]),
  PUBLIC_ENABLE_THEMING: bool(dynamicEnv["PUBLIC_ENABLE_THEMING"]),
  PUBLIC_ENVIRONMENT: environment(dynamicEnv["PUBLIC_ENVIRONMENT"]),
}

// Which fields a search result adds to the name: none by default, "primary"
// or "*" for the relations, address type user-keys for the addresses.
export const searchFields = {
  addressTypes: json<string[]>(dynamicEnv["PUBLIC_SEARCH_ADDRESS_TYPES"], []),
  engagements: dynamicEnv["PUBLIC_SEARCH_ENGAGEMENTS"] ?? "",
  itusers: dynamicEnv["PUBLIC_SEARCH_ITUSERS"] ?? "",
  birthday: bool(dynamicEnv["PUBLIC_SEARCH_BIRTHDAY"]),
  engagementId: bool(dynamicEnv["PUBLIC_SEARCH_ENGAGEMENT_ID"]),
  unitType: bool(dynamicEnv["PUBLIC_SEARCH_UNIT_TYPE"]),
  unitId: bool(dynamicEnv["PUBLIC_SEARCH_UNIT_ID"]),
}
