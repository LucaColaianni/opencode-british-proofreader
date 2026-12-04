import assert from "node:assert/strict"
import { test } from "node:test"
import { highlightRange, issueAt, replaceIssue } from "../src/ranges.js"

test("finds the issue under a word without selecting adjacent whitespace", () => {
  const issues = [{ start: 4, end: 6, message: "Agreement" }]
  assert.equal(issueAt("she go school", issues, 5), issues[0])
  assert.equal(issueAt("she go school", issues, 6), undefined)
})

test("maps multiline UTF-16 indices to highlights excluding line breaks", () => {
  const buffer = { stringIndexToCellOffset: (index) => index }
  assert.deepEqual(highlightRange("go\nschool", buffer, { start: 3, end: 9 }), { start: 2, end: 8 })
})

test("refuses a stale draft and preserves the rest of the text on correction", () => {
  const editor = {
    isDestroyed: false,
    plainText: "she go school",
    editBuffer: { stringIndexToCellOffset: (index) => index },
    setSelection(start, end) { this.selection = { start, end } },
    getSelectedText() { return this.plainText.slice(this.selection.start, this.selection.end) },
    clearSelection() { this.selection = null },
    insertText(value) {
      this.plainText = this.plainText.slice(0, this.selection.start) + value + this.plainText.slice(this.selection.end)
    },
    focus() {},
  }
  assert.equal(replaceIssue(editor, "she go school", { start: 4, end: 6 }, "goes"), true)
  assert.equal(editor.plainText, "she goes school")
  assert.equal(replaceIssue(editor, "she go school", { start: 4, end: 6 }, "goes"), false)
  assert.equal(editor.plainText, "she goes school")
})
