import type { PolicyDraft } from "$lib/utils/policies"
import { writable } from "svelte/store"

// What "Copy policy" was clicked on, unsaved edits included, for the new
// policy to start from. A reload empties it, and the new policy starts empty.
export const policyCopy = writable<PolicyDraft | undefined>(undefined)
