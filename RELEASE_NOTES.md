# v2.3.3 — Initial open-source release

- Multi-select up to six conversations and render them in independent same-origin panes with a shared sidebar.
- Opt-in Continue and Goal cycles, global stop, bounded loading retries and explicit context-length rollover.
- Fix a completion-detection stall when message turn selectors, reply action bars and voice controls are not recognized: the `native-stop-idle` fallback requires a previously observed native Stop control, matching document/route and eight seconds of safe idle state.
- Preserve draft/attachment checks and stop on recognized service limits.
- Add MIT licensing, bilingual documentation, privacy notice and CI tests for the initial public-source package. The v2.3.3 runtime and existing test files are unchanged.

Validation: 104/104 Node tests passed locally. Offline Chromium fixture results are reported in the detailed guide; they are not live ChatGPT validation. Site changes can still affect compatibility.

Installation: extract the ZIP and load the directory containing `manifest.json` through Chrome Developer mode. See README for limitations and responsible use.
