# Bite

- Always use the latest published release of `anomalyco/blood`. Check `gh release list -R anomalyco/blood --limit 1` before starting work and upgrade immediately when a newer release exists.
- Keep `VERSION` in `<blood-version>.<bite-release>` format, starting at `.1` for each new Blood release (e.g. `0.0.26.1`).
- Never require Node.js, Bun, npm, or any JS runtime in the build or server. Ship the browser host unminified by default, and keep all example WASMs zero-import.
- Publishing a release: update `VERSION` and `CHANGELOG.md`, run tests and build, commit and push `main`, then create and push the matching git tag (`git tag -a v<VERSION> -m "Release v<VERSION>" && git push origin v<VERSION>`) so `blood pkg add github:anttikissa/bite@v<VERSION> --path pkg/bite` resolves.
