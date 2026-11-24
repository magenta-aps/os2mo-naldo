import { parse } from "@marcbachmann/cel-js"

export type CelSyntax = { valid: true } | { valid: false; message: string }

// Only syntax, and only a warning: this parser rejects some CEL MO accepts,
// such as `.token.uuid`, and which names a condition may use is MO's to decide.
// An empty condition counts as valid here, as the form reports it as required.
export const checkCelSyntax = (condition: string): CelSyntax => {
  if (!condition.trim()) return { valid: true }
  try {
    parse(condition)
    return { valid: true }
  } catch (err) {
    return { valid: false, message: (err as Error).message }
  }
}
