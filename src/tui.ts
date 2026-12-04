import { Plugin } from "@opencode/plugin/tui"
import type { CliRenderer, EditBufferRenderable, MouseEvent, SyntaxStyle } from "@opentui/core"
import { proofread } from "./proofread.js"
import { highlightRange, issueAt, replaceIssue } from "./ranges.js"

type Issue = Awaited<ReturnType<typeof proofread>>[number]
type PromptEditor = EditBufferRenderable & { placeholder: string | object | null }

const REF_MIN = 65000
const REF_MAX = 65535

// shortcut: the host's prompt textarea is private API; disable on unknown versions or shapes.
function focusedPrompt(renderer: CliRenderer): PromptEditor | undefined {
  const editor = renderer.currentFocusedEditor
  const traits = editor?.traits as { owner?: string; role?: string; status?: string } | undefined
  if (
    !editor || editor.isDestroyed || traits?.owner !== "opencode" || traits.role !== "prompt" ||
    traits.status === "SHELL" || !("placeholder" in editor) || !editor.syntaxStyle
  ) return
  return editor as PromptEditor
}

function unusedRef(editor: PromptEditor) {
  const used = new Set<number>()
  for (let line = 0; line < editor.lineCount; line++) {
    for (const highlight of editor.getLineHighlights(line)) {
      if (highlight.hlRef != null) used.add(highlight.hlRef)
    }
  }
  for (let ref = REF_MAX; ref >= REF_MIN; ref--) if (!used.has(ref)) return ref
}

export default Plugin.define({
  id: "british-proofreader.tui",
  setup(context) {
    if (context.app.version !== "2.4.4") {
      context.ui.toast.show({ message: "British proofreader is not verified for this OpenCode version.", variant: "warning" })
      return
    }

    let active: PromptEditor | undefined
    let style: SyntaxStyle | null = null
    let ref: number | undefined
    let snapshot = ""
    let issues: Issue[] = []
    let revision = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let originalMouseProperty: PropertyDescriptor | undefined
    let wrappedMouse: PromptEditor["processMouseEvent"] | undefined
    let removeContentListener: (() => void) | undefined
    let dragged = false

    function clear() {
      clearTimeout(timer)
      timer = undefined
      revision++
      issues = []
      removeContentListener?.()
      removeContentListener = undefined
      if (active && !active.isDestroyed) {
        if (ref !== undefined) active.removeHighlightsByRef(ref)
        if (wrappedMouse && active.processMouseEvent === wrappedMouse) {
          if (originalMouseProperty) Object.defineProperty(active, "processMouseEvent", originalMouseProperty)
          else Reflect.deleteProperty(active, "processMouseEvent")
        }
      }
      active = undefined
      style = null
      ref = undefined
      originalMouseProperty = undefined
      wrappedMouse = undefined
    }

    function paint() {
      if (!active || active.isDestroyed || ref === undefined || active.plainText !== snapshot) return
      const currentStyle = active.syntaxStyle
      if (!currentStyle) return
      if (currentStyle !== style) {
        style = currentStyle
        style.registerStyle("british-proofreader.issue", { fg: "#e06c75", underline: true })
      }
      const styleId = style.getStyleId("british-proofreader.issue")
      if (styleId === null) return
      active.removeHighlightsByRef(ref)
      for (const issue of issues) {
        const range = highlightRange(snapshot, active.editBuffer, issue)
        if (range) active.addHighlightByCharRange({ ...range, styleId, hlRef: ref })
      }
    }

    function changed() {
      if (!active || active.isDestroyed) return
      const text = active.plainText
      if (text === snapshot) return
      snapshot = text
      const current = ++revision
      clearTimeout(timer)
      issues = []
      if (ref !== undefined) active.removeHighlightsByRef(ref)
      if (!text.trim() || text.startsWith("/")) return
      const editor = active
      timer = setTimeout(async () => {
        try {
          const found = await proofread(text)
          if (editor !== active || revision !== current || editor.isDestroyed || editor.plainText !== text) return
          issues = found
          paint()
        } catch {
          // Proofreading must never interrupt the built-in composer.
        }
      }, 1000)
    }

    async function inspect(editor: PromptEditor, issue: Issue, text: string) {
      if (active !== editor || editor.plainText !== text) return
      const route = context.ui.router.current()
      const options = issue.suggestions
      if (!options.length) {
        await context.ui.dialog.alert({ title: "Proofreading note", message: issue.message })
        return
      }
      const choice = await context.ui.dialog.select({
        title: issue.message,
        options: options.map((suggestion, index) => ({
          title: suggestion.kind === "remove" ? "Remove" : suggestion.text,
          value: String(index),
        })),
      })
      if (choice === undefined || editor !== active || editor.isDestroyed || editor.plainText !== text) return
      const focused = focusedPrompt(context.renderer)
      if (focused && focused !== editor) return
      const now = context.ui.router.current()
      if (now.type !== route.type || (now.type === "session" && route.type === "session" && now.sessionID !== route.sessionID)) return
      const suggestion = options[Number(choice)]
      if (!suggestion) return
      replaceIssue(editor, text, issue, suggestion.kind === "remove" ? "" : suggestion.text)
    }

    function attach(editor: PromptEditor) {
      clear()
      ref = unusedRef(editor)
      if (ref === undefined) return
      active = editor
      snapshot = ""
      dragged = false
      const buffer = editor.editBuffer
      buffer.on("content-changed", changed)
      removeContentListener = () => buffer.off("content-changed", changed)
      // The mouse setters have no getter: wrap dispatch rather than overwriting host handlers.
      originalMouseProperty = Object.getOwnPropertyDescriptor(editor, "processMouseEvent")
      const originalMouse = editor.processMouseEvent
      wrappedMouse = function (this: PromptEditor, event: MouseEvent) {
        originalMouse.call(this, event)
        if (event.type === "drag" || event.type === "drag-end") dragged = true
        if (event.type !== "up" || event.button !== 0 || dragged || this.hasSelection()) {
          if (event.type === "up") dragged = false
          return
        }
        const text = this.plainText
        if (text !== snapshot) return
        const index = buffer.cellOffsetToStringIndex(this.cursorOffset)
        const issue = issueAt(text, issues, index)
        if (issue) queueMicrotask(() => { void inspect(this, issue, text) })
      }
      editor.processMouseEvent = wrappedMouse
      changed()
    }

    const interval = setInterval(() => {
      const editor = focusedPrompt(context.renderer)
      if (editor !== active) {
        if (editor) attach(editor)
        else clear()
      } else if (editor && editor.syntaxStyle !== style && issues.length) {
        paint()
      }
    }, 80)

    context.keymap.layer(() => ({
      mode: "global",
      priority: 10,
      commands: [{
        id: "british-proofreader.inspect",
        title: "Explain proofreading issue at cursor",
        group: "Proofreading",
        palette: true,
        run: () => {
          const editor = focusedPrompt(context.renderer)
          if (!editor || editor !== active || editor.plainText !== snapshot) return false
          const index = editor.editBuffer.cellOffsetToStringIndex(editor.cursorOffset)
          const issue = issueAt(snapshot, issues, index)
          if (!issue) return false
          void inspect(editor, issue, snapshot)
        },
      }],
    }))

    return () => {
      clearInterval(interval)
      clear()
    }
  },
})
