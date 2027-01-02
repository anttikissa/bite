# Bite

Begin with the requested work. Avoid unnecessary delays and CPU use. Share results as they become usable. [94-idk/u94]

Send a direct link to each playable example as soon as it goes online. Run relevant tests afterward. Other examples and releases can wait. [94-idk/u35]

- No magic. App authors must be able to wire their app as they choose and specify all directories explicitly, in code or a config file. Bite must not depend on implicit folder or file conventions (such as `client/`, `server/`, or `bridge.js`).
- Always use the latest published release of `anomalyco/blood`. Check `gh release list -R anomalyco/blood --limit 1` before starting work and upgrade immediately when a newer release exists.
- Keep `VERSION` in `<blood-version>.<bite-release>` format, starting at `.1` for each new Blood release (e.g. `0.0.26.1`).
- The current build checks reject WASM files that declare imports.
- Describe what Bite does for the app author in plain words. Never advertise internal build details in docs, the website, or example content. Mention that WASM files declare no imports only in the `check_wasm_bytes` reference.
- Choose names that clearly describe what Bite does. Use Solid 2 as a reference where the behavior matches. Choose Bite-specific names independently. [94-led/u187, u210]
- Never require Node.js, Bun, npm, or any JS runtime for users building or running Bite. Dev serves unminified `host/bite.js`; prod ships pre-minified `host/bite.min.js` (regenerate with `bun build host/bite.js --minify --outfile=host/bite.min.js` whenever `host/bite.js` changes).
- For local variables in BLH loops, put the double braces beside the loop tags: `<for d in drafts> {{` and `}} </for>`. Indent the body one level. [94-leo/u222]
- Format examples and benchmarks like application code. Indent nested markup and wrap long attribute lists. Benchmark the readable templates with their whitespace intact. [94-lei/u627]
- Component & CSS methodology: every UI piece is a component (`<Name>.blood` + colocated `<Name>.css`) whose root element has class `.Name` (e.g. `.Message`, `.Avatar`, `.Sidebar`, `.Composer`). Use PascalCase ONLY for components, and lowercase for parts and modifiers (`.active`, `.grouped`, `.compact`). Use component-scoped names instead of app/BEM/Tailwind-style prefixes (`sl-msg`, `Message-head`, `av-indigo`, `mob-home`) or utility classes. Scope all component rules with native CSS nesting and direct-child combinators (`>`) inside `.Name { > .part { ... } > h2 { ... } }` so rules never leak into child components.

## UI checks

Read the app-boilerplate AGENTS.md and STYLE.md before UI work. Measure text, fills and edges against their actual backgrounds in every theme, including text selection, hover, pressed, current, keyboard focus and disabled states. Check nested surfaces and selected code as well as plain text.

## What to publish

- **Website copy, styles or docs:** Edit `server/site/Landing.html` for homepage copy. Keep its named slots. Commit the changes and run `./deploy.sh site` (target: 1-5 seconds). It publishes the committed homepage, `server/site/home.md`, site CSS, existing Markdown docs and `BENCHMARKS.md`. It uses the running release's renderer and version. It checks the live pages and CSS with curl and restores the previous pages on failure. To republish earlier content, run `./deploy.sh site <commit>`. Do not rebuild apps for these edits.
- **Examples or compiled website code:** Changes to `.blood` files, routes, the docs catalog, installer or app assets need `./deploy.sh HEAD`. Commit first. Check the changes since the live release, including any later website updates (`readlink "$BITE_HOME/current/site"`). The full deployment replaces both the website and examples. It runs `./build-showcase.sh` itself. For a local build only, run `./build-showcase.sh`.
- **New Bite version:** Update `VERSION` and `CHANGELOG.md`. Run `blood lint`, `blood test pkg/bite/ pkg/bite.server/ server/ examples/todo/ examples/snack/ examples/sigma/`, `./check-size.sh`, `./build.sh`, then `./check-workers.sh`. Commit and push `main`. Run `tag="v$(cat VERSION)" && git tag -a "$tag" -m "Release $tag" && git push origin "$tag"` so `blood pkg add github:anttikissa/bite@v<VERSION> --path pkg/bite` resolves. Deploy the showcase separately if requested.
- **Nightly link check:** `[cron]` in the root `bite.toml` checks the outside links of the live website every night. It writes problems to `$BITE_HOME/data/alerts.log`. `./deploy.sh site` and `./deploy.sh HEAD` stop while that file has lines. Fix the links, empty the file, and deploy again.

For deployments, set `BITE_HOME` to the directory that contains the live `current` link. On the deployment host, run `current=$(systemctl show bite.service -p WorkingDirectory --value) && test -L "$current" && export BITE_HOME="${current%/current}"`. Use `./deploy.sh rollback` to restore the previous showcase. Only a new Bite version needs a version change, changelog entry and tag.

## Documentation and release checks

- Before tagging a release, run `./install.sh` from a clean `git archive` of the release commit with temporary `BITE_BIN_DIR` and `BITE_SHARE_DIR`. Generated files in a working copy can hide missing sources.
- Never publish or finish a change with obsolete documentation. Whenever configuration, CLI behavior, server behavior, or public APIs change, audit and update every affected README section, Learn guide, Reference page, Recipe, website intro page, landing page, and `server/site/docs_catalog.blood` entry in the same pass before pushing or releasing.
- Copy outside links from the real page, never guess an address from a similar one. Run `./check-links.sh` before you publish docs or website copy.
- Keep the Hello World download under 50 KB Brotli. `./check-size.sh` measures it and fails at the limit. If the download grows by more than 1 KB between releases, investigate why.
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
