# Bite

- Always use the latest published release of `anomalyco/blood`. Check `gh release list -R anomalyco/blood --limit 1` before starting work and upgrade immediately when a newer release exists.
- Keep `VERSION` in `<blood-version>.<bite-release>` format, starting at `.1` for each new Blood release (e.g. `0.0.26.1`).
- Never require Node.js, Bun, npm, or any JS runtime for users building or running Bite, and keep all example WASMs zero-import. Dev serves unminified `host/bite.js`; prod ships pre-minified `host/bite.min.js` (regenerate with `bun build host/bite.js --minify --outfile=host/bite.min.js` whenever `host/bite.js` changes).
- Component & CSS methodology: every UI piece is a component (`<Name>.blood` + colocated `<Name>.css`) whose root element has class `.Name` (e.g. `.Message`, `.Avatar`, `.Sidebar`, `.Composer`). Use PascalCase ONLY for components, and lowercase for parts and modifiers (`.active`, `.grouped`, `.compact`). Use component-scoped names instead of app/BEM/Tailwind-style prefixes (`sl-msg`, `Message-head`, `av-indigo`, `mob-home`) or utility classes. Scope all component rules with native CSS nesting inside `.Name { > .part { ... } h2 { ... } }`.
- Publishing a release: update `VERSION` and `CHANGELOG.md`, run `blood lint`, tests, `./check-size.sh`, and `./build.sh` (use `./build-showcase.sh` only for the demo site), commit and push `main`, then create and push the matching git tag (`git tag -a v<VERSION> -m "Release v<VERSION>" && git push origin v<VERSION>`) so `blood pkg add github:anttikissa/bite@v<VERSION> --path pkg/bite` resolves.
- Keep the Hello World download under 50 KB Brotli. `./check-size.sh` measures it and fails at the limit. When a release adds more than 1 KB, find the cause and trim it before you publish.
- Keep `CHANGELOG.md` short and user-facing: state what changed or what is supported, drop filler verbs ("Added"), internal symbol lists, file paths unless useful, and misleading contrasts.
  - Too verbose:
    - `Replaced the hand-rolled HTTP/1.1 server with Blood's first-party http package (BoundServer, Exchange, SseHub, Ticker, PipeLane).`
    - `Added code-first client routing (bite.Url, bite.Params, cx.url(), cx.navigate()) and History API <a href> interception in host/bite.js.`
    - `Fixed mobile viewport locking, single vertical scrolling, keyboard sizing, and iOS focus zoom. Switched mobile Editor to a Write/View toggle, synced textarea selection, and fixed mobile Kanban and Slack layouts.`
  - Desired verbosity:
    - `Switched the server to Blood's http package.`
    - `Client routing with History API and <a href> navigation.`
    - `Fixed basic mobile browser errors in initial examples.`
- Use Simplified Technical English. When writing, avoid garden-path sentences like the plague, and write sentences clearly so there is only one way to parse them.
  - Bad: `Commands such as focus and selection now run after DOM updates flush.` (Multiple ways to parse "selection now" and "DOM updates flush".)
  - Good: `Focusing inputs, setting text selection, and scrolling now happen after Bite finishes updating the page.`
