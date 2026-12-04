import { Dialect, LocalLinter, SuggestionKind } from "harper.js"
import { binary } from "harper.js/binary"

/** @type {LocalLinter | undefined} */
let linter

export async function proofread(text) {
  if (typeof text !== "string") throw new TypeError("Expected prompt text")

  linter ??= new LocalLinter({ binary, dialect: Dialect.British })
  const lints = await linter.lint(text)
  const issues = lints.map((lint) => ({
    start: lint.span().start,
    end: lint.span().end,
    message: lint.message(),
    suggestions: lint.suggestions().map((suggestion) => ({
      text: suggestion.get_replacement_text(),
      kind: suggestion.kind() === SuggestionKind.Remove ? "remove" : "replace",
    })),
  }))
  // shortcut: cover common missing "to" destinations; use a wider grammar rule if needed.
  for (const match of text.matchAll(/\b(?:go|goes|went|going)\s+(school|work|bed)\b/g)) {
    const start = match.index + match[0].lastIndexOf(match[1])
    issues.push({
      start,
      end: start + match[1].length,
      message: "Use 'to' before this destination.",
      suggestions: [{ text: `to ${match[1]}`, kind: "replace" }],
    })
  }
  return issues.sort((a, b) => a.start - b.start)
}

export function applySuggestion(text, issue, suggestion) {
  if (
    typeof text !== "string" ||
    !Number.isInteger(issue?.start) ||
    !Number.isInteger(issue?.end) ||
    issue.start < 0 ||
    issue.end > text.length ||
    issue.start >= issue.end ||
    !["replace", "remove"].includes(suggestion?.kind) ||
    typeof suggestion.text !== "string"
  ) {
    throw new TypeError("Invalid suggestion or issue span")
  }
  return text.slice(0, issue.start) + (suggestion.kind === "remove" ? "" : suggestion.text) + text.slice(issue.end)
}
