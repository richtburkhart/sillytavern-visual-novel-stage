# ST Lab: Visual Novel Stage
Phase 5 isolated prototype. Not installed on the paid SillyHost instance.
Tested against the SillyTavern 1.19.0 event/context API. There is no external
runtime service, package dependency, extension-to-extension API dependency,
or model/classifier call. SillyNPC is optional for inline portraits and is
unmodified. Moonlit Echoes is optional and supplies the existing layout only.
Do not publish any fixture artwork, sample playthrough, or settings.

## Independently install and roll back
1. Publish only the four code/manifest/style files and this README in a
   standalone code-only Git repository. Review the exact tree and tag.
2. For a disposable SillyTavern environment, install the exact reviewed Git
   tag through Extensions > Install extension > Install just for me. A
   local lab may link this directory under the disposable user's extensions
   directory instead. The extension starts unconfigured on a new account and does nothing to
   any chat until its exact scope matches.
3. Upload already-approved transparent PNG/WebP art through SillyTavern's
   private User Images interface. In the test environment only, put the
   approved neutral images under /user/images/. The extension rejects
   off-origin or arbitrary paths and has no bundled art.
4. In Extensions > ST Lab: Visual Novel Stage, open the intended test chat;
   choose Use current chat to fill the exact current chat ID and narrator avatar.
   Add a roster, keep auto false, save, set Visual Novel Mode, and manually
   select a sprite. Reading Mode always hides the stage. Choose Save stage to account. The stage saves only its own account settings
   key; refresh other signed-in browsers to load it. It does not write to chat.
5. To roll back, disable/uninstall only this extension in Manage Extensions,
   then refresh. Optionally clear its account stage setting first. No host
   restore, chat rewrite, or Memory Books changes are needed. If manually
   linked locally, remove just that link and refresh.

Configuration shape:
```json
{"chat":"exact chat ID","narratorAvatar":"exact avatar filename.png","auto":false,"max":1,"cast":[{"name":"Approved Character","src":"/user/images/private/approved-neutral.png"}]}
```

## Automatic pilot behavior
- Enable auto only after a manual check. Canonical speaker labels
  `**Name**: “Dialogue”`, `**Name:** “Dialogue”`, `Name: “Dialogue”`, and
  `=>Name: "Dialogue"` can select the last current speaker. No names inferred
  from incidental narration, player text, code blocks, unknown names, or
  unselected swipes. If a speaker is not inferable, it can hide the stage.
- For explicit blocking, use `Stage present: Name A, Name B`, `Stage enter:
  Name B`, `Stage exit: Name A`, and `Stage present: none`. These are
  optional authored cues, not a new source of canon. An explicit dated
  weekday header with a different location clears old staging. Explicit
  presence excludes absent speakers; exit takes effect in the same turn.
- Default max 1; experimental max 2 shows the current speaker plus one
  declared present character. A speech-only turn never fabricates a second
  person or persists ambiguous presence across turns.
- Rendering reads current selected transcript versions on relevant ST
  events; it stores no derived timeline state. Account-scoped setup and
  temporary manual selection are presentation preferences only. v0.1.0 browser
  configuration can be explicitly adopted by opening settings and saving it
  once; account configuration takes precedence. Clearing the account setting
  prevents an older local copy from taking effect.
- Current dialogue alone cannot prove narrated arrivals/departures, e.g.
  one person mentioning someone or an offscreen voice. Explicit cues are
  needed for silent characters and reliable blocking. The production
  Narrator is not changed, and these cues have not been added to it.
- The renderer is not designed to coexist with an existing, competing stage
  renderer; it temporarily hides only the native expression wrapper while
  it shows a custom sprite and does not touch inline portraits.
- Do not use the prototype on a live save before scoped hosted verification.
  Browser-specific accessibility, iPhone safe areas/keyboard and cue
  reliability in natural generated story remain separate acceptance checks.

## Release verification boundaries
The lab uses WebKit Viewports 402x874 and 1280x900, not physical iPhone Safari.
The smoke fixture uses a private copied user-data root containing approved art;
its screenshot proof may be shared privately with the owner, but copied data,
PNGs, and server logs never belong in the code repository. Test tests use the
ST event API and a disposable in-memory revised transcript for automation.
SillyNPC 0.7.0 may warn that it cannot rebase its own tracker on synthetic
swipes even when extraction is off. The stage does not drive or toggle that
tracker and only uses the selected displayed reply. This remains an isolated
compatibility check, not assurance of SillyNPC tracker accuracy.
