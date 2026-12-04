import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import { registerHooks } from "node:module"
import { test } from "node:test"
import { proofread } from "../src/proofread.js"

// The host supplies this API at runtime; unit tests need only Plugin.define.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@opencode/plugin/tui") {
      return { url: "data:text/javascript,export const Plugin = { define: value => value }", shortCircuit: true }
    }
    return nextResolve(specifier, context)
  },
})
const plugin = (await import("../src/tui.ts")).default
await proofread("she go school")

function editor(text = "she go school", traits = { owner: "opencode", role: "prompt" }) {
  const buffer = new EventEmitter()
  buffer.stringIndexToCellOffset = (index) => index
  buffer.cellOffsetToStringIndex = (index) => index
  const highlights = []
  const style = {
    registerStyle() {},
    getStyleId() { return 1 },
  }
  return {
    traits,
    isDestroyed: false,
    placeholder: "",
    syntaxStyle: style,
    editBuffer: buffer,
    plainText: text,
    lineCount: 1,
    cursorOffset: 4,
    highlights,
    processMouseEvent(event) { this.cursorOffset = event.offset ?? this.cursorOffset },
    getLineHighlights() { return highlights },
    removeHighlightsByRef(ref) {
      for (let i = highlights.length - 1; i >= 0; i--) {
        if (highlights[i].hlRef === ref) highlights.splice(i, 1)
      }
    },
    addHighlightByCharRange(value) { highlights.push(value) },
    hasSelection() { return !!this.selection },
    setSelection(start, end) { this.selection = { start, end } },
    getSelectedText() { return this.plainText.slice(this.selection.start, this.selection.end) },
    clearSelection() { this.selection = null },
    insertText(value) {
      this.plainText = this.plainText.slice(0, this.selection.start) + value + this.plainText.slice(this.selection.end)
      this.clearSelection()
      buffer.emit("content-changed")
    },
    focus() {},
    type(value) {
      this.plainText = value
      buffer.emit("content-changed")
    },
  }
}

function host(version = "2.4.4") {
  const renderer = { currentFocusedEditor: null }
  const toasts = []
  let command
  let select = async () => undefined
  let route = { type: "session", sessionID: "one" }
  const context = {
    app: { version },
    renderer,
    keymap: { layer(factory) { command = factory().commands[0] } },
    ui: {
      toast: { show(value) { toasts.push(value) } },
      router: { current: () => route },
      dialog: {
        select(value) { return select(value) },
        async alert() {},
      },
    },
  }
  return {
    context, renderer, toasts,
    get command() { return command },
    choose(fn) { select = fn },
    navigate(value) { route = value },
  }
}

async function settle() {
  for (let i = 0; i < 10; i++) await new Promise(setImmediate)
}

test("only verified OpenCode 2.4.4 attaches to its prompt editor", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] })
  const unsupported = host("2.4.5")
  const draft = editor()
  unsupported.renderer.currentFocusedEditor = draft
  assert.equal(plugin.setup(unsupported.context), undefined)
  t.mock.timers.tick(1200)
  assert.equal(draft.highlights.length, 0)
  assert.equal(draft.editBuffer.listenerCount("content-changed"), 0)
  assert.equal(unsupported.toasts.length, 1)

  const supported = host()
  const shell = editor("echo hello", { owner: "opencode", role: "prompt", status: "SHELL" })
  supported.renderer.currentFocusedEditor = shell
  const unload = plugin.setup(supported.context)
  t.mock.timers.tick(80)
  assert.equal(shell.editBuffer.listenerCount("content-changed"), 0)
  const other = editor("other", { owner: "third-party", role: "prompt" })
  supported.renderer.currentFocusedEditor = other
  t.mock.timers.tick(80)
  assert.equal(other.editBuffer.listenerCount("content-changed"), 0)
  unload()
})

test("paints only the current draft and clears its own state on reload", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] })
  const app = host()
  const draft = editor()
  const originalMouse = draft.processMouseEvent
  const unrelated = { hlRef: 42, start: 0, end: 1 }
  draft.highlights.push(unrelated)
  app.renderer.currentFocusedEditor = draft
  const unload = plugin.setup(app.context)

  t.mock.timers.tick(80)
  assert.notEqual(draft.processMouseEvent, originalMouse)
  draft.type("The colour is beautifull.")
  t.mock.timers.tick(1000)
  await settle()
  assert.ok(draft.highlights.some((item) => item.hlRef !== 42))

  draft.type("A clean draft.")
  assert.deepEqual(draft.highlights, [unrelated])
  t.mock.timers.tick(1000)
  await settle()
  assert.deepEqual(draft.highlights, [unrelated])

  unload()
  assert.equal(draft.processMouseEvent, originalMouse)
  assert.equal(draft.editBuffer.listenerCount("content-changed"), 0)
  assert.deepEqual(draft.highlights, [unrelated])
})

test("a correction replaces only one issue; switching editors cancels an open dialog", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] })
  const app = host()
  const first = editor()
  const originalMouse = first.processMouseEvent
  app.renderer.currentFocusedEditor = first
  const unload = plugin.setup(app.context)
  t.mock.timers.tick(80)
  t.mock.timers.tick(1000)
  await settle()

  app.choose(async ({ options }) => options.find((option) => option.title === "goes")?.value)
  first.processMouseEvent({ type: "up", button: 0, offset: 4 })
  await settle()
  assert.equal(first.plainText, "she goes school")
  assert.ok(app.command)

  first.type("she go school")
  t.mock.timers.tick(1000)
  await settle()
  let answer
  app.choose(() => new Promise((resolve) => { answer = resolve }))
  first.processMouseEvent({ type: "up", button: 0, offset: 4 })
  await settle()
  assert.equal(typeof answer, "function")
  const second = editor()
  app.renderer.currentFocusedEditor = second
  t.mock.timers.tick(80)
  answer("0")
  await settle()
  assert.equal(first.plainText, "she go school")
  assert.equal(first.processMouseEvent, originalMouse)
  unload()
})

test("a dialog may temporarily take focus without cancelling a valid correction", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] })
  const app = host()
  const draft = editor()
  app.renderer.currentFocusedEditor = draft
  const unload = plugin.setup(app.context)
  t.mock.timers.tick(80)
  t.mock.timers.tick(1000)
  await settle()

  app.choose(async ({ options }) => {
    app.renderer.currentFocusedEditor = null
    return options.find((option) => option.title === "goes")?.value
  })
  app.command.run()
  await settle()
  assert.equal(draft.plainText, "she goes school")
  unload()
})

test("selection, dragging, and stale diagnostics cannot change a draft", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] })
  const app = host()
  const draft = editor()
  app.renderer.currentFocusedEditor = draft
  const unload = plugin.setup(app.context)
  t.mock.timers.tick(80)
  t.mock.timers.tick(1000)
  await settle()

  let dialogs = 0
  app.choose(async () => { dialogs++; return "0" })
  draft.setSelection(0, 3)
  draft.processMouseEvent({ type: "up", button: 0, offset: 4 })
  draft.clearSelection()
  draft.processMouseEvent({ type: "drag", button: 0, offset: 4 })
  draft.processMouseEvent({ type: "up", button: 0, offset: 4 })
  await settle()
  assert.equal(dialogs, 0)
  assert.equal(draft.plainText, "she go school")

  draft.type("she go school!")
  assert.equal(draft.highlights.length, 0)
  draft.processMouseEvent({ type: "up", button: 0, offset: 4 })
  await settle()
  assert.equal(dialogs, 0)
  t.mock.timers.tick(1000)
  draft.type("A clean draft.")
  await settle()
  assert.equal(draft.highlights.length, 0)
  draft.type("she go school!")
  t.mock.timers.tick(1000)
  await settle()
  assert.ok(draft.highlights.length)
  unload()
})

test("a session change or reload while a dialog is open leaves the draft unchanged", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] })
  const app = host()
  const draft = editor()
  app.renderer.currentFocusedEditor = draft
  const unload = plugin.setup(app.context)
  t.mock.timers.tick(80)
  t.mock.timers.tick(1000)
  await settle()

  let answer
  app.choose(() => new Promise((resolve) => { answer = resolve }))
  assert.equal(app.command.run(), undefined)
  await settle()
  assert.equal(typeof answer, "function")
  app.navigate({ type: "session", sessionID: "two" })
  answer("0")
  await settle()
  assert.equal(draft.plainText, "she go school")

  app.navigate({ type: "session", sessionID: "one" })
  app.command.run()
  await settle()
  unload()
  answer("0")
  await settle()
  assert.equal(draft.plainText, "she go school")
  assert.equal(draft.editBuffer.listenerCount("content-changed"), 0)
})
