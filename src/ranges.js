/** @template {{start:number,end:number}} T @param {string} text @param {T[]} issues @param {number} index @returns {T | undefined} */
export function issueAt(text, issues, index) {
  if (!Number.isInteger(index) || index < 0 || index >= text.length) return
  return issues.find((issue) => issue.start <= index && index < issue.end)
}

/** @param {string} text @param {{stringIndexToCellOffset(index:number):number}} buffer @param {{start:number,end:number}} issue */
export function highlightRange(text, buffer, issue) {
  const start = buffer.stringIndexToCellOffset(issue.start) - (text.slice(0, issue.start).match(/\n/g)?.length ?? 0)
  const end = buffer.stringIndexToCellOffset(issue.end) - (text.slice(0, issue.end).match(/\n/g)?.length ?? 0)
  return end > start ? { start, end } : undefined
}

/**
 * @param {{isDestroyed:boolean,plainText:string,editBuffer:{stringIndexToCellOffset(index:number):number},setSelection(start:number,end:number):void,getSelectedText():string,clearSelection():unknown,insertText(text:string):void,focus():void}} editor
 * @param {string} original
 * @param {{start:number,end:number}} issue
 * @param {string} replacement
 */
export function replaceIssue(editor, original, issue, replacement) {
  if (editor.isDestroyed || editor.plainText !== original || issue.start >= issue.end) return false
  const start = editor.editBuffer.stringIndexToCellOffset(issue.start)
  const end = editor.editBuffer.stringIndexToCellOffset(issue.end)
  editor.setSelection(start, end)
  if (editor.getSelectedText() !== original.slice(issue.start, issue.end)) {
    editor.clearSelection()
    return false
  }
  editor.insertText(replacement)
  editor.focus()
  return true
}
