import assert from "node:assert/strict"
import { test } from "node:test"
import { applySuggestion, proofread } from "../src/proofread.js"

test("reports British English spelling errors and local replacements", async () => {
  const text = "The colour is beautifull."
  const issues = await proofread(text)
  const typo = issues.find((issue) => text.slice(issue.start, issue.end) === "beautifull")
  assert.ok(typo, JSON.stringify(issues))
  const correction = typo.suggestions.find((suggestion) => suggestion.text === "beautiful")
  assert.ok(correction, JSON.stringify(typo))
  assert.equal(applySuggestion(text, typo, correction), "The colour is beautiful.")
})

test("detects grammar errors without flagging British spelling", async () => {
  const issues = await proofread("The colour is a example.")
  assert.ok(issues.some((issue) => issue.message && issue.suggestions.length > 0), JSON.stringify(issues))
  assert.ok(issues.every((issue) => issue.start !== 4), JSON.stringify(issues))
})

test("uses British spelling and UTF-16 offsets after emoji", async () => {
  const text = "🧑‍💻 The color is beautifull."
  const issues = await proofread(text)
  assert.ok(issues.some((issue) => text.slice(issue.start, issue.end) === "color"), JSON.stringify(issues))
  assert.ok(issues.some((issue) => text.slice(issue.start, issue.end) === "beautifull"), JSON.stringify(issues))
})

test("suggests the missing preposition in the example prompt", async () => {
  const text = "she go school"
  const issues = await proofread(text)
  const verb = issues.find((issue) => text.slice(issue.start, issue.end) === "go")
  const destination = issues.find((issue) => text.slice(issue.start, issue.end) === "school")
  assert.ok(verb?.suggestions.some((suggestion) => suggestion.text === "goes"))
  assert.ok(destination?.suggestions.some((suggestion) => suggestion.text === "to school"))
  const withVerb = applySuggestion(text, verb, verb.suggestions.find((suggestion) => suggestion.text === "goes"))
  const after = await proofread(withVerb)
  const remaining = after.find((issue) => withVerb.slice(issue.start, issue.end) === "school")
  assert.equal(applySuggestion(withVerb, remaining, remaining.suggestions[0]), "she goes to school")
})

test("rejects invalid spans rather than changing the wrong text", () => {
  assert.throws(() => applySuggestion("abc", { start: 0, end: 9 }, { kind: "replace", text: "x" }))
})
