# Stage 0.3: scene backgrounds and Events

This release preserves native SillyTavern 1.19 chat and prompt handling. No additional model requests, server plug-ins or bundled artwork. The legacy prose-driven sprite stage is retained; experimental generated cue markers are not part of this release.

- Events appear on the exact account-saved stage scopes that already have a story calendar. Core school dates are read-only. Story-created commitments are saved in this browser’s IndexedDB, separately for each account, chat and card. Export/import uses the same scope and rejects divergent edits. No native chat or account save is triggered by the Events panel.
- The clock is derived only from the selected story header. Rewinds restore the last surviving revision or place the commitment in Review. Protected confirmed events notify the Narrator rather than force the player to participate or declare an outcome. A player-directed skip still takes precedence.
- Optional per-scope `backgrounds: { locations: [{ location, src, aliases: [] }], parents: [{ location, parent }] }` indexes approved existing local art. Use image paths under `/backgrounds/` or `/user/images/`. The renderer follows the selected scene or the currently visible VN passage. No automatic background setting or native global setting is written; the native backdrop is revealed when no match exists.
- Update only this extension. Configure the intended disposable scope before deployment. To roll back, restore the previous manifest and re-update only this extension; events can be exported first. Do not clear native chat or Memory Books data.

The disposable verification covered desktop and a 402 px touch-sized Chromium viewport, not a physical iPhone.
