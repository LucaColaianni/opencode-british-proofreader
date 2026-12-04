### Feature hasn't been suggested before.

- [x] I have verified this feature I'm about to request hasn't been suggested before.

### Describe the enhancement you want to request

A TUI plugin that checks a prompt locally while the user types currently has to open a second editor. The V2 plugin API has `session.composer.top`, but it cannot observe or annotate the built-in composer. #51209 asks for draft read/write and #65338 asks for ghost-text suggestions; neither covers clickable diagnostic ranges.

Could the TUI plugin API expose a small, **client-local** composer diagnostics surface?

- Subscribe to draft text changes, with composer/session identity, mode and a revision token. Do not send unsent text to the server.
- Mark text ranges in the existing composer with semantic error/warning styling (for example, red underlines), and let a plugin handle mouse click or keyboard activation on a range to show an explanation and alternatives.
- Replace one range atomically, guarded by the draft revision, without submitting or clearing unrelated text, attachments or mentions. The host should handle Unicode/display-cell offsets.
- Clear diagnostics on edit, session switch or plugin unload. Plugins own their debounce, checker and correction UI; OpenCode need not bundle a grammar engine or start a service.

For example, after a one-second pause in `she go school`, an offline British English plugin could mark `go`; selecting it would explain subject-verb agreement and offer `goes` in the same composer. This is separate from ghost text (#65338) and would build on draft access (#51209).

Is this API shape in scope? I would wait for design feedback before preparing an implementation PR.
