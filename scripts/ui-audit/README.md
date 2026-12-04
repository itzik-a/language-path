# UI audit

`npm run audit` opens the app in headless Chrome as an iPhone 16, an iPad Air (portrait and landscape) and a Mac,
in light and dark (and the Bear style on a short list). It visits every screen, sheet and flow in `screens.ts` in
Japanese, and the sweep's screens (Today, a review, Read, a story, a conversation, Words, a word, scripts, grammar,
practice, build-up) in each of the other ten languages on the iPhone and the Mac. It screenshots each one and runs
the checks in `checks.ts` on the page. The report is `.ui-audit/latest/report.html`. Run it outside the sandbox,
because Chrome can't start inside it.

- **The app**: `vite.audit.ts` builds the real app into `.ui-audit/app` with `hook.ts` imported first. The hook
  gives the harness `window.__audit`, which loads the made-up state, and finds what to open in a language. The
  site's own build never has the hook. The app runs from a `file://` URL because the sandbox can't open a local
  port.
- **The data**: `fixture.ts`, made up and dated from today, built from the app's own starter words and stories:
  words being learnt and known, a read story with a listening check, two conversations (one reviewed), a grammar
  lesson with drills for each language's first topic, a build-up session, two weeks of progress, an imported file.
  None of it is mine. There's a Claude key that's never used: Chrome fails every request (`chrome.ts`), so nothing
  leaves the Mac.
- **Chrome**: `chrome.ts` drives Chrome over `--remote-debugging-pipe`. It handles touch or mouse input, the
  coarse pointer, an iOS user agent and the safe areas (`Emulation.setSafeAreaInsetsOverride`). To simulate the
  on-screen keyboard it shrinks the viewport by 336px, as iOS does.
- **What the checks look for**:
  - the page scrolling sideways, or something past the screen's edge
  - text cut off without an ellipsis (fields included)
  - floating bars overlapping each other
  - the end of a list under a bottom bar
  - tap targets under 44px (touch devices; a word in a sentence is text, not a button)
  - text contrast below 4.5:1 (3:1 for large text; not in Bear, whose greys are Bear's own)
  - buttons under the status bar or in the home indicator's strip
  - Arabic (or Hebrew) laid out left to right
  - text on top of text
  - broken images and buttons with no name
  - steps that didn't work (`fail` in a flow)

  They report what a rule can see. Some reports are false alarms (an Arabic word inside English text, say), so the
  screenshots and contact sheets (`contact/*.png`) still need a look.
- **The run's folder**: `.ui-audit/runs/<time>/` holds `shots/<variant>/<screen>.png` (and `-end.png`, the page
  scrolled to its end), `results.json`, `contact/` and `report.html`. Screenshots that differ from the run before
  are outlined in the report.
- **A review**: put `review.json` in the run's folder, in the form `[{ title, severity, detail, shots, fix }]`.
  Then `npm run audit:report` puts it at the top of the report.

Options: `--only=iphone-light,mac` (variant ids or prefixes) · `--screens=today,reader` · `--langs=ar,ru` (the
sweep's languages) · `--jobs=5` · `--no-build`.

To add a screen, add it to `SCREENS` in `screens.ts` (and its id to `SWEEP` to see it in every language). A new
page or sheet should get one. A step can call `ctx.fail("…")` when the app doesn't do what it should.
