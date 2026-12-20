# Stage 0.3.1

- Keep the mobile storytelling shortcuts on one horizontally scrollable row above the composer with 44 px targets; preserve the existing desktop placement and native mode toggle.
- Edit predefined calendar milestones only in an explicitly configured playthrough. An edit overrides the built-in schedule there without changing the original World Info files. User-authored academy edits survive ordinary swipes; story-derived commitments still need a surviving source revision.
- Private calendar profiles and audited Lorebook timing rules are supplied in an account's exact stage scope, not committed to this repository. If not configured, the existing calendar remains read-only and custom events still work.
- Event changes remain in browser-local storage. Back them up using Events Export. No chat-metadata writes and no extra model requests. Existing presentation, narrator instructions, and generation settings are unchanged. Restore the prior manifest to roll back without rewriting a chat.
