# OpenCode British Proofreader

Experimental, entirely local British English proofreading in **OpenCode's built-in TUI composer**. No separate editor, extra command or user-managed proofreading server.

On OpenCode **2.4.4**, pause for one second while typing a normal prompt. Harper's British English grammar and spelling issues are underlined in red. Click an underlined word to see its explanation and alternatives; you can also put the cursor on it and use the "Explain proofreading issue at cursor" command from the command palette. Choosing an alternative replaces only that range, keeps the rest of the draft, and never sends it. The checker runs as bundled WebAssembly (Apache-2.0); text is not transmitted for proofreading. Sending a prompt still uses OpenCode's configured provider.

The checker is not a comprehensive grammar engine. A small additional rule catches the missing `to` in `she go school`, so both `goes` and `to school` are offered separately; other missing prepositions may still be missed. Shell mode and slash commands are excluded.

## Install locally

Add the **absolute path of this directory** to `plugins` in the global `~/.config/opencode/cli.json` (preserve any other entries):

```json
{
  "plugins": ["/absolute/path/to/opencode-british-proofreader"]
}
```

In the current development environment, this is already configured. Run `/reload` in OpenCode to pick up source changes. The plugin is TUI-only; it does not belong in `opencode.json`.

## Important compatibility warning

OpenCode does **not** publish a composer extension API. This plugin recognises OpenCode's private `owner: "opencode", role: "prompt"` editor trait and temporarily wraps that editor's mouse dispatch. It restores the original method and removes only its own highlights on unload. If the editor does not match the expected shape, or the OpenCode version is not **2.4.4**, it does nothing rather than risk changing an unrelated draft. It does not modify any OpenCode files.

This is a proof of concept, **not ready for community publication**. The automated macOS pseudo-terminal smoke test checks that OpenCode 2.4.4 displays underlines on both issues in `she go school` without submitting it. An earlier pseudo-terminal test also verified clicking and correcting both issues in the built-in composer. Real mouse selection, prompt attachments, other terminals and Linux/Windows are not yet tested. An [upstream request for a stable composer diagnostics API](https://github.com/anomalyco/opencode/issues/68224) is open; this workaround should be removed when that API is available.

## Develop

With Node.js 24:

```sh
nvm use
npm ci
npm test
npm run check
```

For the supported TUI version, configure the local plugin as above and run `python3 test/smoke-tui.py` on macOS. This starts an isolated OpenCode 2.4.4 TUI, types a draft without sending it, and checks both underlines. Integration tests in `test/tui.test.js` cover editor switches, pending checks, selection/drag, dialog cancellation and cleanup on unload.

Before sharing the plugin, also check manually in a real terminal: clicking an underline and choosing a correction must preserve the rest of the draft without submitting it; switching sessions or reloading while a suggestion dialog is open must not alter the previous draft; selecting text with the mouse, multiline/Unicode text and drafts with attachments must not lose content. The PTY smoke test does **not** cover those interactions.

Node.js 18 cannot initialise this Harper WebAssembly build in the current environment. OpenCode bundles its own runtime; end users do not need to start a Node.js process. `npm audit --omit=dev` currently reports transitive vulnerabilities from `@opencode/plugin`, including a Windows `cross-spawn` advisory without an available upstream fix. Review them before publishing.
