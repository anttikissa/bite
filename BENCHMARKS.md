# Bite Benchmarks

Browser and server measurements for Bite `v0.0.30.8` on Blood `0.0.30` (measured 2027-01-01 to 2027-01-02; browser and transfer sizes updated for `v0.0.30.8`, server HTTP/SQLite workloads unchanged from `v0.0.30.7`).

## Summary

1. **Server memory footprint and headroom:** 2.8 MB idle RAM and 19.3 MB for 1,000 live SQLite+SSE users at 1.5 ms p99 on one Linux ARM core, compared to Bun `1.4.4` at 18.4 MB idle and 50.7 MB / 15.7 ms p99. On the same synthetic workload, Bite serves roughly 50% more concurrent chat users before saturation than Bun (1,500 users at 86 ms p99 vs Bun saturating at 2.3 s p99). Direct-to-bytes `.blh` SSR renders 1,000 rows 73.9% faster than `blood-web` (`76.2 us` vs `292.2 us`). Only Bun and `blood-web` were measured; native servers in Rust, Zig, or Go are expected to be comparable.
2. **Browser DOM performance:** On Apple M5 macOS Chrome (11 targets interleaved), Bite (`1.046x` baseline) finishes in the top tier alongside Solid 2 (`1.030x`, `+1.5%`), `blood-web-slots` (`1.032x`), Leptos (`1.039x`), Silkenweb (`1.048x`), Svelte 5 (`1.051x`), and Dioxus (`1.053x`), while running **2.7% faster** than Vue 3.5 (`1.074x`), **9.1% faster** than `blood-web` VDOM (`1.151x`), and **17.6% faster** than React 19 (`1.270x`). Bite is fastest overall on 10,000-row creation (`203.2 ms`).
3. **Browser memory footprint:** On Apple M5 macOS Chrome (OS `Physical footprint`), Bite uses the **least RAM among all 10 real frameworks at 10,000 rows** (**182.7 MB**): **3.8% less** than Svelte 5 (`190.0 MB`), **3.9% less** than Solid 2 (`190.1 MB`), **12.9% less** than Vue 3.5 (`209.7 MB`), **13.5% less** than React 19 (`211.2 MB`), **13.9% less** than Leptos (`212.2 MB`), **16.9% less** than Dioxus (`219.9 MB`), and **17.0% less** than `blood-web` VDOM (`220.1 MB`), just ahead of `blood-web-slots` (`183.0 MB`).
4. **Minimum download size:** Every Bite app has a ~44 KB Brotli floor (Hello World is **44.3 KB** for Blood's WebAssembly runtime and Bite's 12.5 KB JS host). Tiny apps cannot beat hand-written VanillaJS (1.0 KB), Svelte 5 (9.7 KB), Solid 2 (20.0 KB), `blood-web-slots` (23.3 KB), or Vue 3.5 (23.4 KB). On the keyed table app, Bite transfers **49.8 KB** -- right beside Leptos (49.3 KB), **13.8% smaller** than React 19 (57.8 KB), and **57.2% smaller** than Dioxus (116.5 KB). Comparisons on larger apps against React and Solid ports of Snack are planned.

## What was tested

- **Bite (`v0.0.30.8`, Blood):** Blood HTML (`.blh`) UI compiled to WebAssembly with a small JS host, plus a native Blood HTTP and SQLite server.
- **Solid 2 (`2.0.6`, JavaScript):** Fine-grained reactive JS framework with no virtual DOM.
- **Svelte (`5.42`, JavaScript):** Compiled fine-grained reactive JS framework with runes.
- **Vue (`3.5.39`, JavaScript):** Reactive component framework with compiled templates and VDOM patching.
- **React (`19.3.1`, JavaScript):** Virtual-DOM JS UI framework (`react-hooks`).
- **`vanillajs-lite` (JavaScript, baseline only):** Minimal hand-written DOM code written solely for this benchmark. Not a viable framework for real apps; included only as the `1.000x` lower-bound reference.
- **`blood-web` & `blood-web-slots` (Blood -> WebAssembly):** Another Blood 0.0.30 web framework (`0ceb45c`), tested in both its default flat-arena VDOM mode (`blood-web`) and its low-level VDOM-free slot-template mode (`blood-web-slots`).
- **Silkenweb (Rust -> WebAssembly):** Fine-grained reactive Rust UI framework with no virtual DOM.
- **Leptos (`0.7`, Rust -> WebAssembly):** Full-stack Rust UI framework with fine-grained reactive signals.
- **Dioxus (`0.7.2`, Rust -> WebAssembly):** Full-stack Rust UI framework with React-like components.
- **Bun (`1.4.4`, JavaScript/TypeScript):** JS runtime with a built-in HTTP server and SQLite driver, used as the server baseline.

## Methodology and hardware

- **Browser machine (primary): macOS ARM64 (Apple M5, 24 GB RAM, macOS 27.2.1), Google Chrome `159.0.8154.113`.** All 11 browser targets ran interleaved in one session: 5 CPU runs per test and 3 fresh-tab OS memory runs per workload (`vmmap --summary` `Physical footprint`, matching Activity Monitor's Memory column), medians reported.
- **Server machine: Linux ARM64 (Hetzner Cloud CAX21, 4-vCPU Ampere Neoverse-N1, 8 GB RAM).** Ran all single-core server tests (Blood `0.0.30` vs Bun `1.4.4` and `blood-web` SSR), plus a secondary Linux ARM64 Chromium `158.0.8127.36` browser cross-check noted in footnotes below.
- **Build settings:** Bite apps and servers used full optimizations (`bite build --full`, plus a `wasm-opt` size pass matching the Rust WebAssembly builds). Competing JS and Rust browser builds are the official keyed builds from `krausest/js-framework-benchmark`; `blood-web` builds are its own keyed table benchmarks. All 11 targets passed keyed DOM identity checks before timing.

---

## 1. Browser DOM speed (`js-framework-benchmark`, keyed)

Measured in **macOS ARM64 (Apple M5) Google Chrome 159**, 5 runs per test (click to paint). Lower is better. Ratios use `vanillajs-lite` (`1.000x`, hand-written JS baseline, not a framework) as the reference.

### Apple M5 macOS Chrome 159 summary (11 targets)

**Solid 2 (`2.0.6`)** finishes first among real frameworks at **`1.030x`** (`+3.0%` vs `vanillajs-lite`), with seven frameworks clustered inside a 2.2% band because browser layout and paint dominate click-to-paint time on Apple M5: Solid 2 (`1.030x`), `blood-web-slots` (`1.032x`), Leptos (`1.039x`), **Bite (`1.046x`)**, Silkenweb (`1.048x`), Svelte 5 (`1.051x`), and Dioxus (`1.053x`). **Bite** finishes ahead of Vue 3.5 (`1.074x`, `-2.7%`), `blood-web` VDOM (`1.151x`, `-9.1%`), and React 19 (`1.270x`, `-17.6%`).

Across pure script execution time (sum of `medianScriptMs` across all 9 tests, excluding browser paint), Bite uses **`44.9 ms`** -- behind `blood-web-slots` (`36.3 ms`), Solid 2 (`37.7 ms`), and Svelte 5 (`39.4 ms`), and ahead of Silkenweb (`55.9 ms`), Vue 3.5 (`63.2 ms`), Dioxus (`72.4 ms`), `blood-web` VDOM (`77.2 ms`), Leptos (`81.7 ms`), and React 19 (`184.1 ms`).

| Framework | Language | vs `vanillajs-lite` (baseline) | Bite vs framework | Total script CPU (9 tests) |
|---|---|---:|---:|---:|
| `vanillajs-lite` *(reference, not a framework)* | JS | baseline (1.000x) | +4.6% | 22.8 ms |
| **Solid 2** (`2.0.6`) *(winner)* | JS | **+3.0% (1.030x)** | +1.5% | 37.7 ms |
| `blood-web-slots` | Blood -> WASM | +3.2% (1.032x) | +1.3% | **36.3 ms** |
| Leptos (`0.7`) | Rust -> WASM | +3.9% (1.039x) | +0.6% | 81.7 ms |
| **Bite** (`v0.0.30.8`) | Blood -> WASM | +4.6% (1.046x) | -- | 44.9 ms |
| Silkenweb | Rust -> WASM | +4.8% (1.048x) | **-0.2%** | 55.9 ms |
| Svelte (`5.42`) | JS | +5.1% (1.051x) | **-0.5%** | 39.4 ms |
| Dioxus (`0.7.2`) | Rust -> WASM | +5.3% (1.053x) | **-0.7%** | 72.4 ms |
| Vue (`3.5.39`) | JS | +7.4% (1.074x) | **-2.7%** | 63.2 ms |
| `blood-web` (VDOM) | Blood -> WASM | +15.1% (1.151x) | **-9.1%** | 77.2 ms |
| React `19.3.1` | JS | +27.0% (1.270x) | **-17.6%** | 184.1 ms |

### Apple M5 macOS Chrome 159 per-test medians (`runs=5`, click to paint)

Bold marks the fastest real framework on each test (excluding the hand-written `vanillajs-lite` reference).

| Test | `vanilla` | Bite | Solid 2 | Svelte 5 | Vue 3.5 | `bw-slots` | `blood-web` | Silkenweb | Leptos | Dioxus | React 19 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Create 1,000 rows | 41.8 ms | 46.6 ms | **38.1 ms** | 39.1 ms | 49.2 ms | 42.8 ms | 44.2 ms | 48.5 ms | 42.0 ms | 44.2 ms | 39.9 ms |
| Replace 1,000 rows | 38.3 ms | 43.8 ms | 40.7 ms | 40.3 ms | 38.2 ms | 41.2 ms | 47.8 ms | **35.8 ms** | 40.1 ms | 46.6 ms | 44.8 ms |
| Update every 10th | 34.4 ms | 30.9 ms | 37.0 ms | 37.6 ms | 35.4 ms | 36.1 ms | 42.1 ms | **29.8 ms** | 36.2 ms | 37.1 ms | 41.9 ms |
| Select row | 23.7 ms | 27.1 ms | 24.3 ms | **24.1 ms** | 27.8 ms | 24.2 ms | 29.7 ms | 27.9 ms | 28.5 ms | 30.5 ms | 28.5 ms |
| Swap two rows | 35.2 ms | 29.3 ms | 36.6 ms | 37.1 ms | 40.1 ms | 35.2 ms | 43.3 ms | 38.4 ms | **26.2 ms** | 29.2 ms | 96.6 ms |
| Remove one row | 34.8 ms | 29.9 ms | 35.6 ms | 35.6 ms | 28.2 ms | 32.2 ms | 38.2 ms | 29.5 ms | 27.7 ms | **27.1 ms** | 28.2 ms |
| Create 10,000 rows | 209.6 ms | **203.2 ms** | 214.5 ms | 214.8 ms | 231.7 ms | 208.0 ms | 243.6 ms | 226.3 ms | 255.0 ms | 231.4 ms | 324.4 ms |
| Append 1,000 rows | 44.2 ms | 53.1 ms | 42.5 ms | 47.6 ms | 51.1 ms | 43.9 ms | **39.3 ms** | 48.4 ms | 53.6 ms | 45.4 ms | 47.9 ms |
| Clear 1,000 rows | 28.2 ms | 38.8 ms | 33.1 ms | 33.9 ms | **32.3 ms** | 34.9 ms | 35.3 ms | 35.8 ms | 34.3 ms | 34.2 ms | 39.7 ms |

*Linux ARM64 footnote (Chromium 158, `v0.0.30.7`, 5 runs):* On the slower Linux ARM server CPU, script time is a larger share of each frame and Bite finished first among real frameworks at `1.026x`, ahead of Solid 2 (`1.066x`, `-3.8%`), Dioxus (`1.122x`, `-8.6%`), Leptos (`1.212x`, `-15.4%`), and React 19 (`1.620x`, `-36.7%`).

---

## 2. Browser tab memory (real OS process RAM)

Values are the renderer process **Physical footprint** on **Apple M5 macOS Chrome 159** (`vmmap --summary`, matching Activity Monitor's Memory column) after garbage collection (median of 3 fresh tabs per workload). Lower is better. Percentages compare against **Solid 2** (`190.1 MB` at 10,000 rows); `vanillajs-lite` is listed as a non-framework reference.

**Bite (`v0.0.30.8`)** uses the **least RAM among all 10 real frameworks at 10,000 rows** (**182.7 MB**, `-3.9%` vs Solid 2, `-3.8%` vs Svelte 5, `-12.9%` vs Vue 3.5, `-13.5%` vs React 19, `-13.9%` vs Leptos, `-16.9%` vs Dioxus, and `-17.0%` vs `blood-web` VDOM). **Svelte 5** uses the least RAM when idle (`17.0 MB`) and at 1,000 rows (`38.3 MB`), and **Solid 2** uses the least after 5x clear (`28.1 MB`).

| Framework | Language | Idle | 1,000 rows | 10,000 rows | After 5x clear |
|---|---|---:|---:|---:|---:|
| `vanillajs-lite` *(reference, not a framework)* | JS | -2.9% (16.8 MB) | -12.9% (35.1 MB) | -10.2% (170.7 MB) | -8.5% (25.7 MB) |
| **Bite** (`v0.0.30.8`) *(10k winner)* | Blood -> WASM | +9.2% (18.9 MB) | -0.2% (40.2 MB) | **-3.9% (182.7 MB)** | +14.9% (32.3 MB) |
| `blood-web-slots` | Blood -> WASM | +4.0% (18.0 MB) | -1.5% (39.7 MB) | -3.7% (183.0 MB) | +10.0% (30.9 MB) |
| Svelte (`5.42`) | JS | **-1.7% (17.0 MB)** | **-5.0% (38.3 MB)** | -0.1% (190.0 MB) | +5.3% (29.6 MB) |
| **Solid 2** (`2.0.6`) *(baseline)* | JS | 17.3 MB | 40.3 MB | 190.1 MB | **28.1 MB** |
| Silkenweb | Rust -> WASM | +6.4% (18.4 MB) | 0.0% (40.3 MB) | +2.1% (194.1 MB) | +11.4% (31.3 MB) |
| Vue (`3.5.39`) | JS | +2.3% (17.7 MB) | +1.2% (40.8 MB) | +10.3% (209.7 MB) | +7.8% (30.3 MB) |
| React `19.3.1` | JS | +11.0% (19.2 MB) | +8.4% (43.7 MB) | +11.1% (211.2 MB) | +17.1% (32.9 MB) |
| Leptos (`0.7`) | Rust -> WASM | +8.1% (18.7 MB) | +9.2% (44.0 MB) | +11.6% (212.2 MB) | +20.6% (33.9 MB) |
| Dioxus (`0.7.2`) | Rust -> WASM | +11.6% (19.3 MB) | +8.9% (43.9 MB) | +15.7% (219.9 MB) | +35.9% (38.2 MB) |
| `blood-web` (VDOM) | Blood -> WASM | +6.4% (18.4 MB) | +4.2% (42.0 MB) | +15.8% (220.1 MB) | +19.6% (33.6 MB) |

**Measurement note:** The standard `js-framework-benchmark` memory test calls `performance.measureUserAgentSpecificMemory()`. In Chromium, that API omits `WebAssembly.Memory` (filling a 16 MB WebAssembly heap changed its reading by 0.0003 MB, whereas a 16 MB JS `ArrayBuffer` added 16.00 MB). Reading OS process memory (`Physical footprint` on macOS, `Private_Dirty` on Linux) counts DOM nodes, JS heap, WebAssembly linear memory, and compiled code together. At 10,000 rows, WebAssembly linear memory is `5.1 MB` in `blood-web-slots`, `6.7 MB` in Silkenweb, `11.1 MB` in Bite (down from `17.8 MB` in `v0.0.30.7`), `16.8 MB` in Leptos, `30.1 MB` in `blood-web` VDOM, and `31.5 MB` in Dioxus.

*Linux ARM64 footnote (Chromium 158, `v0.0.30.7`, `Private_Dirty`):* Same framework ranking at 10,000 rows: Solid 2 `160.7 MB`, Bite `163.5 MB` (`+1.7%`), Leptos `180.9 MB` (`+12.6%`), React 19 `183.6 MB` (`+14.2%`), Dioxus `187.9 MB` (`+16.9%`).

---

## 3. Transfer and bundle sizes

All Brotli sizes use `brotli -q 11`. Every WebAssembly row sums the `.wasm` module and its JavaScript host or glue (`host/bite.min.js` for Bite).

### Framework comparison (keyed table app, plus Bite Hello World)

Bite's Hello World floor is **44.3 KB** Brotli (31.8 KB WASM + 12.5 KB JS host), so tiny apps cannot beat VanillaJS, Svelte 5, Solid 2, `blood-web-slots`, or Vue 3.5. On the keyed table app, Bite's `.wasm` binary (37.3 KB) is smaller than Silkenweb (41.2 KB), Leptos (46.1 KB), and Dioxus (106.8 KB); total transfer with the JS host is **49.8 KB** (`-13.8%` vs React 19, `-57.2%` vs Dioxus, and within `0.5 KB` of Leptos).

| App | Language | Raw | Brotli (`-q 11`) | Breakdown |
|---|---|---:|---:|---|
| `vanillajs-lite` *(reference, not a framework)* | JS | 2.3 KB | **1.0 KB** | `Main.js` (992 B) |
| **Svelte** (`5.42`) | JS | 27.0 KB | **9.7 KB** | `main.js` (9,716 B) |
| Solid 2 (`2.0.6`) | JS | 56.9 KB | **20.0 KB** | `main.js` (20,015 B) |
| `blood-web-slots` | Blood -> WASM | 56.5 KB | **23.3 KB** | 16.7 KB WASM + 6.6 KB JS |
| Vue (`3.5.39`) | JS | 65.5 KB | **23.4 KB** | `index.js` (23,427 B) |
| `blood-web` (VDOM) | Blood -> WASM | 105.9 KB | **40.6 KB** | 28.2 KB WASM + 12.4 KB JS |
| **Bite Hello World** (`v0.0.30.8`) | Blood -> WASM | 117.0 KB | **44.3 KB** | 31.8 KB WASM + 12.5 KB host JS |
| Silkenweb | Rust -> WASM | 176.8 KB | **44.9 KB** | 41.2 KB WASM + 3.7 KB JS |
| Leptos (`0.7`) | Rust -> WASM | 193.5 KB | **49.3 KB** | 46.1 KB WASM + 3.2 KB JS |
| **Bite Benchmark** (`v0.0.30.8`) | Blood -> WASM | 131.7 KB | **49.8 KB** | 37.3 KB WASM + 12.5 KB host JS |
| React `19.3.1` (`react-hooks`) | JS | 214.8 KB | **57.8 KB** | `main.js` (57,790 B) |
| Dioxus (`0.7.2`) | Rust -> WASM | 425.6 KB | **116.5 KB** | 106.8 KB WASM + 9.7 KB JS |

### Bite host and example WASM sizes (default `bite build`)

Default `bite build` compiles faster than `bite build --full`, with slightly larger binaries.

| Artifact | Raw | Brotli (`-q 11`) |
|---|---:|---:|
| `host/bite.min.js` (prod host, shared & cached) | 34.1 KB | 12.5 KB |
| `host/bite.js` (dev host, unminified) | 80.5 KB | 21.1 KB |
| `hello.wasm` (minimal app) | 88.1 KB | 32.5 KB |
| `todo.wasm` (TodoMVC) | 138.3 KB | 47.2 KB |
| `kanban.wasm` (4-column board) | 154.2 KB | 52.1 KB |
| `editor.wasm` (Markdown editor + undo/OT) | 173.9 KB | 59.3 KB |
| `auth.wasm` (Auth, sessions & devices) | 207.6 KB | 67.6 KB |
| `snack.wasm` (Full-featured Slack clone) | 808.4 KB | 195.8 KB |

---

## 4. Server performance (Linux ARM64, single core)

All server runs execute on one **Hetzner Cloud CAX21** (Linux ARM64, 4-vCPU Ampere Neoverse-N1, 8 GB RAM) with a single-core server process and a native C `epoll` load generator on the other cores. Both engines run identical routes, payloads, and SQLite schemas (`WAL` journal mode, `synchronous = NORMAL`).

This is a synthetic benchmark: it omits TLS termination, authentication, rate limiting, file uploads, and complex queries found in production API servers. Only Bun `1.4.4` was measured; native servers in Rust, Zig, or Go are expected to perform in a comparable range.

### 4.1 Idle HTTP server memory

Measured from `/proc/<pid>/smaps_rollup` after warming one request to `/api/slack/channels`.

| Metric | Winner | Bite (Blood `0.0.30`) | Bun `1.4.4` (baseline) |
|---|---|---:|---:|
| Resident set size (RSS) | **Bite (-84.6%)** | **2.8 MB** (2,904 KB) | 18.4 MB (18,832 KB) |
| Proportional set size (PSS) | **Bite (-50.7%)** | **1.7 MB** (1,783 KB) | 3.5 MB (3,616 KB) |

### 4.2 Synthetic chat workload (SQLite + multi-channel SSE)

Each simulated user holds 2 persistent TCP sockets (one API socket + one live SSE stream) and belongs to 50 channels out of 500 total (~9,800 seeded messages). Operations mix 70% new messages and thread replies, 20% reaction toggles, and 10% edits, each committed to SQLite and fanned out over SSE to online channel members. Each run measures 10 seconds after ramp-up.

| Users (sockets) | Engine | p99 vs Bun | Ops/s | SSE msgs/s | p50 | p95 | p99 | Max | Peak RSS | Avg CPU | Drops |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1,000 (2,000) | **Bite (Blood `0.0.30`)** | **-90.7%** | 100.0 | 31,939 | 0.61 ms | 0.94 ms | 1.46 ms | 2.20 ms | 19.3 MB | 38.3% | 0 |
| 1,000 (2,000) | Bun `1.4.4` (baseline) | baseline | 100.0 | 31,991 | 1.28 ms | 13.81 ms | 15.70 ms | 18.71 ms | 50.7 MB | 62.3% | 0 |
| 1,500 (3,000) | **Bite (Blood `0.0.30`)** | **-96.2%** | 150.1 | 70,658 | 0.93 ms | 15.84 ms | 86.00 ms | 155.38 ms | 24.2 MB | 69.9% | 0 |
| 1,500 (3,000) | Bun `1.4.4` (baseline) | baseline | 122.7 | 58,580 | 1,380.0 ms | 2,137.4 ms | 2,286.5 ms | 2,336.0 ms | 59.9 MB | 100.3% | 0 |
| 2,000 (4,000) | **Bite (Blood `0.0.30`)** | **-72.7%** | 193.8 | 106,235 | 441.2 ms | 1,427.3 ms | 1,725.6 ms | 1,820.1 ms | 79.2 MB | 98.5% | 0 |
| 2,000 (4,000) | Bun `1.4.4` (baseline) | baseline | 96.4 | 60,891 | 3,790.6 ms | 6,166.7 ms | 6,321.5 ms | 6,331.5 ms | 72.5 MB | 100.3% | 0 |

At 1,500 users, Bite still holds 86 ms p99 (70% CPU) while Bun is saturated at 2.3 s p99 (100% CPU). At 2,000 users, both servers saturate one core; Bite delivers 74.5% more SSE events/s (`106.2k` vs `60.9k`) and 2.0x the write ops/s.

### 4.3 High-concurrency HTTP keep-alive scaling

Persistent HTTP/1.1 keep-alive connections, each sending 1 `GET /api/slack/channels` request per second over a 6-second measurement window after ramp-up.

| Connections | Engine | Req/s | p50 | p95 | p99 | Max | Peak RSS | Avg CPU | Drops |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 20,000 | **Bite (Blood `0.0.30`)** | 20,000 | 0.69 ms | 1.82 ms | 2.84 ms | 7.04 ms | 6.5 MB | 72.0% | 0 |
| 20,000 | Bun `1.4.4` (baseline) | 19,925 | 18.10 ms | 39.12 ms | 41.82 ms | 47.82 ms | 45.1 MB | 102.0% | 0 |
| 25,000 | Bun `1.4.4` (baseline) | 20,946 | 561.5 ms | 1,145.6 ms | 1,196.1 ms | 1,208.6 ms | 46.1 MB | 101.8% | 0 |
| 30,000 | **Bite (Blood `0.0.30`)** | 30,002 | 1.17 ms | 2.28 ms | 3.45 ms | 8.59 ms | 8.8 MB | 91.8% | 0 |
| 35,000 | **Bite (Blood `0.0.30`)** | 35,000 | 1.24 ms | 2.44 ms | 4.34 ms | 5.81 ms | 9.6 MB | 99.2% | 0 |

### 4.4 Peak single-core HTTP throughput (1,000 connections)

1,000 persistent HTTP/1.1 keep-alive connections pushed at short request intervals over a 6-second measurement window.

| Profile | Engine | Req/s | p50 | p95 | p99 | Max | Peak RSS | Avg CPU | Drops |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Low-latency (`33 ms` pacing) | **Bite (Blood `0.0.30`)** | 30,300 | 0.86 ms | 2.69 ms | 4.99 ms | 11.29 ms | 3.1 MB | 82.1% | 0 |
| Peak (`25 ms` pacing) | **Bite (Blood `0.0.30`)** | 39,998 | 1.33 ms | 4.51 ms | 10.49 ms | 14.53 ms | 3.1 MB | 94.1% | 0 |
| Low-latency (`50 ms` pacing) | Bun `1.4.4` (baseline) | 20,006 | 2.07 ms | 7.21 ms | 11.71 ms | 22.20 ms | 38.8 MB | 97.2% | 0 |
| Peak (`40 ms` pacing) | Bun `1.4.4` (baseline) | 21,488 | 22.73 ms | 48.22 ms | 50.97 ms | 53.65 ms | 38.6 MB | 102.5% | 0 |

Bite completed every request at the highest load tested (39,998 req/s) at 94.1% CPU; Bun reached its limit at 21,488 req/s.

### 4.5 Native SSR template rendering (`.blh` direct-to-bytes vs `blood-web`)

Measured on Linux ARM64 (Hetzner Cloud CAX21, 3x41 interleaved runs) rendering identical escaped HTML tables. Lower is better.

| Workload (output size) | Winner | Bite `@blh_stream` | Bite `HtmlOut` | `blood-web` (baseline) |
|---|---|---:|---:|---:|
| 100 rows (`9,256 B`) | **Bite (`-76.7%`)** | **7.11 us** | 7.18 us | 30.48 us |
| 1,000 rows (`91,161 B`) | **Bite (`-73.9%`)** | **76.21 us** | 76.35 us | 292.20 us |

`@blh_stream` shares one stateless `.blh` template across client WebAssembly and direct-to-bytes server rendering with `+0 B` added to client WebAssembly output.
