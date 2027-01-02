# Bite Benchmarks

Browser and server measurements for Bite `v0.0.30.7` on Blood `0.0.30` (measured 2027-01-01).

## Summary

1. **Server memory footprint and headroom:** 2.8 MB idle RAM and 19.3 MB for 1,000 live SQLite+SSE users at 1.5 ms p99 on one Linux ARM core, compared to Bun `1.4.4` at 18.4 MB idle and 50.7 MB / 15.7 ms p99. On the same synthetic workload, Bite serves roughly 50% more concurrent chat users before saturation than Bun (1,500 users at 86 ms p99 vs Bun saturating at 2.3 s p99). Only Bun was measured; native servers in Rust, Zig, or Go are expected to be comparable.
2. **Browser DOM performance:** Matches Solid 2 (`1.026x` vs `1.066x` baseline on Linux ARM Chromium; `1.042x` vs `1.053x` on macOS ARM Chrome) and outperforms React 19 (`1.620x`), Dioxus (`1.122x`), and Leptos (`1.212x`).
3. **Browser memory footprint:** Real OS tab process RAM (28.7 MB at 1,000 rows, 163.5 MB at 10,000 rows) matches Solid 2 within 2% to 3% and uses 7% to 13% less RAM than React 19, Leptos, and Dioxus.
4. **Minimum download size:** Every Bite app has a ~46 KB Brotli floor (Hello World is 46.1 KB for Blood's WebAssembly runtime and Bite's 12.2 KB JS host). Tiny apps cannot beat hand-written VanillaJS (1.0 KB) or Solid 2 (20.0 KB). On the keyed table app, Bite transfers 52.6 KB -- smaller than React 19 (57.8 KB) and Dioxus (116.5 KB). Comparisons on larger apps against React and Solid ports of Snack are planned.

## What was tested

- **Bite (`v0.0.30.7`, Blood):** Blood UI compiled to WebAssembly with a small JS host, plus a native Blood HTTP and SQLite server.
- **Solid 2 (`2.0.6`, JavaScript):** Fine-grained reactive JS framework with no virtual DOM.
- **React (`19.3.1`, JavaScript):** Virtual-DOM JS UI framework (`react-hooks`).
- **`vanillajs-lite` (JavaScript, baseline only):** Minimal hand-written DOM code written solely for this benchmark. Not a viable framework for real apps; included only as the `1.000x` lower-bound reference.
- **Dioxus (`0.7.2`, Rust -> WebAssembly):** Full-stack Rust UI framework with React-like components.
- **Leptos (`0.7`, Rust -> WebAssembly):** Full-stack Rust UI framework with fine-grained reactive signals.
- **Bun (`1.4.4`, JavaScript/TypeScript):** JS runtime with a built-in HTTP server and SQLite driver, used as the server baseline.

## Methodology and hardware

- **Linux ARM64 (Hetzner Cloud CAX21, 4-vCPU Ampere Neoverse-N1, 8 GB RAM):** Ran all 6 browser targets in Chromium `158.0.8127.36` (interleaved in one run; 5 speed runs and 3 fresh-tab OS memory runs per workload, medians reported) and all single-core server tests (Blood `0.0.30` vs Bun `1.4.4`).
- **macOS ARM64 (Apple Silicon):** Ran a 4-target Chrome `159.0.8154.113` speed cross-check (5 runs each) covering Bite, Solid 2, React 19, and `vanillajs-lite`.
- **Build settings:** Bite apps and servers used full optimizations (`bite build --full`, plus a `wasm-opt` size pass matching the Rust WebAssembly builds). Competing browser builds are the official keyed builds from `krausest/js-framework-benchmark`. All targets passed keyed DOM identity checks before timing.

---

## 1. Browser DOM speed (`js-framework-benchmark`, keyed)

Lower is better. Ratios use `vanillajs-lite` (`1.000x`, hand-written JS baseline, not a framework) as the reference.

### Linux ARM64 Chromium 158 summary (6 targets)

Among real frameworks, **Bite** (`1.026x`) and **Solid 2** (`1.066x`) are within 3.8%, ahead of Dioxus (`-8.6%`), Leptos (`-15.4%`), and React 19 (`-36.7%`).

| Framework | Language | vs `vanillajs-lite` (baseline) | Bite vs framework |
|---|---|---:|---:|
| `vanillajs-lite` *(reference, not a framework)* | JS | **baseline (1.000x)** | +2.6% |
| **Bite** (`v0.0.30.7`) | Blood -> WASM | **+2.6% (1.026x)** | -- |
| Solid 2 (`2.0.6`) | JS | +6.6% (1.066x) | **-3.8%** |
| Dioxus (`0.7.2`) | Rust -> WASM | +12.2% (1.122x) | **-8.6%** |
| Leptos (`0.7`) | Rust -> WASM | +21.2% (1.212x) | **-15.4%** |
| React `19.3.1` | JS | +62.0% (1.620x) | **-36.7%** |

### Linux ARM64 Chromium 158 per-test medians (`runs=5`, click to paint)

Bold marks the fastest real framework on each test (excluding the hand-written `vanillajs-lite` reference).

| Test | `vanilla` | Bite | Solid 2 | Dioxus | Leptos | React 19 |
|---|---:|---:|---:|---:|---:|---:|
| Create 1,000 rows | 215.7 ms | 214.4 ms | **210.7 ms** | 223.7 ms | 254.2 ms | 228.6 ms |
| Replace 1,000 rows | 188.3 ms | **195.9 ms** | 236.0 ms | 242.4 ms | 280.1 ms | 291.3 ms |
| Update every 10th | 134.3 ms | **140.2 ms** | 148.1 ms | 142.9 ms | 144.5 ms | 163.5 ms |
| Select row | 54.0 ms | 49.6 ms | **43.4 ms** | 43.7 ms | 56.9 ms | 67.2 ms |
| Swap two rows | 97.3 ms | **113.2 ms** | 116.3 ms | 113.9 ms | 117.9 ms | 918.1 ms |
| Remove one row | 81.0 ms | **82.2 ms** | 86.4 ms | 84.9 ms | 88.5 ms | 91.3 ms |
| Create 10,000 rows | 1,546.9 ms | **1,638.8 ms** | 1,694.5 ms | 1,852.7 ms | 2,087.0 ms | 2,179.4 ms |
| Append 1,000 rows | 250.5 ms | 264.7 ms | **226.8 ms** | 280.1 ms | 258.0 ms | 260.4 ms |
| Clear 1,000 rows | 97.6 ms | **93.7 ms** | 126.6 ms | 145.8 ms | 150.6 ms | 193.6 ms |

### macOS ARM64 (Apple Silicon) Chrome 159 cross-check (4 targets, `runs=5`)

On macOS Apple Silicon Chrome, Bite (`1.042x`) and Solid 2 (`1.053x`) are 1.0% apart, and Bite is 25.9% faster than React 19. Dioxus and Leptos were measured on Linux ARM64 only.

| Framework | Language | vs `vanillajs-lite` (baseline) | Bite vs framework |
|---|---|---:|---:|
| `vanillajs-lite` *(reference, not a framework)* | JS | **baseline (1.000x)** | +4.2% |
| **Bite** (`v0.0.30.7`) | Blood -> WASM | **+4.2% (1.042x)** | -- |
| Solid 2 (`2.0.6`) | JS | +5.3% (1.053x) | **-1.0%** |
| React `19.3.1` | JS | +40.7% (1.407x) | **-25.9%** |

| Test | `vanilla` | Bite | Solid 2 | React 19 |
|---|---:|---:|---:|---:|
| Create 1,000 rows | 46.9 ms | 51.0 ms | **49.4 ms** | 61.9 ms |
| Replace 1,000 rows | 42.4 ms | 46.3 ms | **40.1 ms** | 55.0 ms |
| Update every 10th | 41.5 ms | **44.0 ms** | 47.3 ms | 54.1 ms |
| Select row | 25.7 ms | **22.6 ms** | 28.2 ms | 26.9 ms |
| Swap two rows | 37.8 ms | 42.6 ms | **42.2 ms** | 126.6 ms |
| Remove one row | 34.1 ms | 37.8 ms | **35.7 ms** | 36.5 ms |
| Create 10,000 rows | 240.4 ms | 260.4 ms | **250.8 ms** | 407.5 ms |
| Append 1,000 rows | 47.5 ms | **51.5 ms** | 52.9 ms | 66.2 ms |
| Clear 1,000 rows | 39.8 ms | **35.3 ms** | 37.6 ms | 43.4 ms |

---

## 2. Browser tab memory (real OS process RAM)

Values are unshared RAM (`Private_Dirty`) for each tab's Linux ARM64 Chromium 158 renderer process, read from `/proc/<pid>/smaps_rollup` after garbage collection (median of 3 fresh tabs per workload). Lower is better. Percentages compare against **Solid 2** (the leanest real framework); `vanillajs-lite` is listed as a non-framework reference.

**Solid 2** uses the least RAM among real frameworks. **Bite** stays within 3.4% of Solid 2 at 1,000 rows and 1.7% at 10,000 rows, and uses less RAM than React 19 (`-7.1%` / `-11.0%`), Leptos (`-8.3%` / `-9.6%`), and Dioxus (`-10.3%` / `-13.0%`).

| Framework | Language | Idle | 1,000 rows | 10,000 rows | After 5x clear |
|---|---|---:|---:|---:|---:|
| `vanillajs-lite` *(reference, not a framework)* | JS | -6.5% (7.9 MB) | -9.0% (25.3 MB) | -9.6% (145.4 MB) | -15.3% (13.4 MB) |
| **Solid 2** (`2.0.6`) *(framework baseline)* | JS | **8.5 MB** | **27.8 MB** | **160.7 MB** | **15.9 MB** |
| **Bite** (`v0.0.30.7`) | Blood -> WASM | +13.5% (9.6 MB) | +3.4% (28.7 MB) | +1.7% (163.5 MB) | +5.9% (16.8 MB) |
| Leptos (`0.7`) | Rust -> WASM | +12.9% (9.6 MB) | +12.8% (31.3 MB) | +12.6% (180.9 MB) | +25.6% (19.9 MB) |
| React `19.3.1` | JS | +10.2% (9.4 MB) | +11.1% (30.9 MB) | +14.2% (183.6 MB) | +8.1% (17.2 MB) |
| Dioxus (`0.7.2`) | Rust -> WASM | +17.1% (9.9 MB) | +15.3% (32.0 MB) | +16.9% (187.9 MB) | +42.5% (22.6 MB) |

**Measurement note:** The standard `js-framework-benchmark` memory test calls `performance.measureUserAgentSpecificMemory()`. In Chromium, that API omits `WebAssembly.Memory` (filling a 16 MB WebAssembly heap changed its reading by 0.0003 MB, whereas a 16 MB JS `ArrayBuffer` added 16.00 MB). Reading OS process `Private_Dirty` counts DOM nodes, JS heap, WebAssembly linear memory, and compiled code together.

---

## 3. Transfer and bundle sizes

All Brotli sizes use `brotli -q 11`. Every WebAssembly row sums the `.wasm` module and its JavaScript host or glue (`host/bite.min.js` for Bite).

### Framework comparison (keyed table app, plus Bite Hello World)

Bite's Hello World floor is 46.1 KB Brotli (34.0 KB WASM + 12.2 KB JS host), so tiny apps cannot beat VanillaJS or Solid 2. On the keyed table app, Bite's `.wasm` binary (40.4 KB) is smaller than Leptos (46.1 KB) and Dioxus (106.8 KB); total transfer with the JS host is 52.6 KB (`-9.0%` vs React 19, `-54.8%` vs Dioxus).

| App | Language | Raw | Brotli (`-q 11`) | Breakdown |
|---|---|---:|---:|---|
| `vanillajs-lite` *(reference, not a framework)* | JS | 2.3 KB | **1.0 KB** | `Main.js` (993 B) |
| **Solid 2** (`2.0.6`) | JS | 56.9 KB | **20.0 KB** | `main.js` (20,015 B) |
| **Bite Hello World** (`v0.0.30.7`) | Blood -> WASM | 121.9 KB | **46.1 KB** | 34.0 KB WASM + 12.2 KB host JS |
| Leptos (`0.7`) | Rust -> WASM | 193.5 KB | **49.3 KB** | 46.1 KB WASM + 3.2 KB JS |
| **Bite Benchmark** (`v0.0.30.7`) | Blood -> WASM | 141.2 KB | **52.6 KB** | 40.4 KB WASM + 12.2 KB host JS |
| React `19.3.1` (`react-hooks`) | JS | 214.8 KB | **57.8 KB** | `main.js` (57,790 B) |
| Dioxus (`0.7.2`) | Rust -> WASM | 425.6 KB | **116.5 KB** | 106.8 KB WASM + 9.7 KB JS |

### Bite host and example WASM sizes (default `bite build`)

Default `bite build` compiles faster than `bite build --full`, with slightly larger binaries.

| Artifact | Raw | Brotli (`-q 11`) |
|---|---:|---:|
| `host/bite.min.js` (prod host, shared & cached) | 33.4 KB | 12.2 KB |
| `host/bite.js` (dev host, unminified) | 79.0 KB | 20.8 KB |
| `hello.wasm` (minimal app) | 104.0 KB | 36.7 KB |
| `todo.wasm` (TodoMVC) | 134.1 KB | 45.5 KB |
| `kanban.wasm` (4-column board) | 149.4 KB | 49.9 KB |
| `editor.wasm` (Markdown editor + undo/OT) | 167.2 KB | 56.6 KB |
| `auth.wasm` (Auth, sessions & devices) | 204.1 KB | 65.8 KB |
| `snack.wasm` (Full-featured Slack clone) | 807.1 KB | 193.5 KB |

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
