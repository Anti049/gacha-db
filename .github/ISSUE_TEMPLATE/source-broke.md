---
name: A data source broke
about: Steps for fixing a source whose format changed (docs/running.md#when-a-source-breaks).
title: "Source broke: "
labels: source
---

- [ ] Error read in Settings → Data sources, and the source's latest stored response checked.
- [ ] New response saved as a fixture; the parser updated until its fixture test passes (old fixture kept
      if the old format can still appear).
- [ ] `bun apps/worker/src/cli.ts renormalise <source>` re-read the stored responses (no days lost).
- [ ] Patch release: `## vX.Y.Z` in CHANGELOG.md, tag pushed.
- [ ] Admin inbox fallbacks retired by themselves once the source worked again.
