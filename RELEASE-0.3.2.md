# Visual Novel compact cues: isolated rollout candidate

Code only. No cast art, provider credentials, story text, user configuration, or test chat data. Do not apply with the Events/toolbar release. Nothing in this directory was published or installed in a hosted active chat.

## Behavior

- Uses the existing stage and installed actor/pose map. Actors can enter, leave, or change expressions independently in one step, including silent reactions.
- A single optional final HTML comment indexes blank-line-separated passages from 1, including the scene header. `<!--WV1 2:+Actor_A,+Actor_B;3:Actor_A/amusement,Actor_B/disapproval;4:-Actor_B-->` is an example, not chat content.
- Approved cues replay in the selected swipe only. They are kept as native per-message/per-swipe presentation metadata with a content revision marker, not in stored prose. The revision marker is only a local edit detector. No extra model calls, emotion storage, cartography, or separate data store.
- Reading Mode and default unconfigured stage behavior stay as before. A missing or malformed footer does not force stage movement.

## Compatibility and opt-in

Verified development base is SillyTavern 1.19 using the exact 0.3.1 base; new entry and modules are versioned 024. This candidate deliberately gates on **already enabled** native NanoGPT Chat Completion streaming and model GLM-5.2. It never changes the provider, stream setting, model, or sampling.

1. Back up the hosted instance/current stage release. Work on a dedicated disposable narrator card and chat with isolated memory state. Do not install on a card used by other playthroughs for the hosted test.
2. Install the 0.3.2 package without changing the Stage scope of the active playthrough. It retains the 0.3.1 toolbar, calendar adapter, stylesheet, and module paths. The native hook fails without disabling ordinary staging if unavailable.
3. Import the matching JSON in the native Regex UI as character-scoped assistant output, enable character Regex for the **disposable** card, and keep it out of global and preset scopes. Native Regex must remove the footer before assigning assistant output. Markdown-only/prompt-only settings do not protect raw text used by Memory Books.
4. Explicitly opt in only the exact disposable stage scope with `cueMode: true` and existing expression-art map. Nothing appends a cue prompt to unconfigured scopes, groups, quiet/continued generations, unsupported providers/settings, or when the active exact guard is missing/modified/disabled.
5. Test regular generation, a real alternate via native swipe, Back, Reading Mode, and device/reload. Inspect the actual outbound request, generated selected prose and swipe fields, and Memory Books scene/lore extraction. Test hard interruption and Stop. Verify a no-cue scene behaves normally.
6. Keep live disabled until a hosted disposable end-to-end test passes without changing the real chat or its prompt/settings.

## Rollback

Turn off the exact chat's `cueMode` first and reload to clear transient instructions. After verifying nothing is generating, remove the scoped regex rule and roll back the stage/add-on files independently. Existing stored prose remains readable; prior presentation metadata is harmless without the reader. Do not rewrite or delete chat history or Memory Books. Never remove the sanitizer ahead of the cue writer during generation.

This integrates through tested ST native capabilities but is version-specific. Nonstream cue prompting intentionally remains off because it lacks an equally early raw carrier before native text assignment; unknown or changed provider behavior must likewise fail closed. Real iPhone testing is separate from a phone-sized browser check.
