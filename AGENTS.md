# Bite

- Always use the latest published release of `anomalyco/blood`. Check `gh release list -R anomalyco/blood --limit 1` before starting work and upgrade immediately when a newer release exists.
- Keep `VERSION` in `<blood-version>.<bite-release>` format, starting at `.1` for each new Blood release (e.g. `0.0.26.1`).
- Never require Node.js, Bun, npm, or any JS runtime in the build or server. Ship the browser host unminified by default, and keep all example WASMs zero-import.
- Keep scrolling policy in userland CSS/DOM/app code, never in `pkg/bite/`.
