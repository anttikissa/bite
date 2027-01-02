# Bite Benchmarks

Browser and server measurements for Bite `v0.0.30.8` on Blood `0.0.30` (measured 2027-01-01 to 2027-01-02; browser and transfer sizes updated for `v0.0.30.8`, server HTTP/SQLite workloads unchanged from `v0.0.30.7`).

## Summary

1. **Server memory footprint and headroom:** 2.8 MB idle RAM and 19.3 MB for 1,000 live SQLite+SSE users at 1.5 ms p99 on one Linux ARM core, compared to Bun `1.4.4` at 18.4 MB idle and 50.7 MB / 15.7 ms p99. On the same synthetic workload, Bite serves roughly 50% more concurrent chat users before saturation than Bun (1,500 users at 86 ms p99 vs Bun saturating at 2.3 s p99). Direct-to-bytes `.blh` SSR renders 1,000 rows 73.9% faster than `blood-web` (`76.2 us` vs `292.2 us`). Only Bun and `blood-web` were measured; native servers in Rust, Zig, or Go are expected to be comparable.
2. **Browser DOM performance:** On Apple M5 macOS Chrome (6 targets interleaved), Bite (`0.957x` baseline) finishes first overall: **4.9% faster** than Solid 2 (`1.006x`), **6.5% faster** than Leptos (`1.023x`), **7.9% faster** than Dioxus (`1.039x`), and **21.3% faster** than React 19 (`1.217x`), winning 1,000-row creation (`40.2 ms`) and 1,000-row clear (`30.2 ms`).
3. **Browser memory footprint:** On Apple M5 macOS Chrome (OS `Physical footprint`), Bite uses **40.2 MB** at 1,000 rows (`-0.2%` vs Solid 2's `40.3 MB`) and **183.1 MB** at 10,000 rows -- **3.7% less** than Solid 2 (`190.1 MB`), **13.6% less** than React 19 (`211.8 MB`), **14.8% less** than Leptos (`214.9 MB`), and **16.5% less** than Dioxus (`219.3 MB`).
4. **Minimum download size:** Every Bite app has a ~44 KB Brotli floor (Hello World is **44.3 KB** for Blood's WebAssembly runtime and Bite's 12.5 KB JS host). Tiny apps cannot beat hand-written VanillaJS (1.0 KB) or Solid 2 (20.0 KB). On the keyed table app, Bite transfers **49.8 KB** -- right beside Leptos (49.3 KB), **13.8% smaller** than React 19 (57.8 KB), and **57.2% smaller** than Dioxus (116.5 KB). Comparisons on larger apps against React and Solid ports of Snack are planned.

## What was tested

- **Bite (`v0.0.30.8`, Blood):** Blood HTML (`.blh`) UI compiled to WebAssembly with a small JS host, plus a native Blood HTTP and SQLite server.
- **Solid 2 (`2.0.6`, JavaScript):** Fine-grained reactive JS framework with no virtual DOM.
- **React (`19.3.1`, JavaScript):** Virtual-DOM JS UI framework (`react-hooks`).
- **`vanillajs-lite` (JavaScript, baseline only):** Minimal hand-written DOM code written solely for this benchmark. Not a viable framework for real apps; included only as the `1.000x` lower-bound reference.
- **Dioxus (`0.7.2`, Rust -> WebAssembly):** Full-stack Rust UI framework with React-like components.
- **Leptos (`0.7`, Rust -> WebAssembly):** Full-stack Rust UI framework with fine-grained reactive signals.
- **Bun (`1.4.4`, JavaScript/TypeScript):** JS runtime with a built-in HTTP server and SQLite driver, used as the server baseline.

## Methodology and hardware

- **Browser machine (primary): macOS ARM64 (Apple M5, 24 GB RAM, macOS 27.2.1), Google Chrome `159.0.8154.113`.** All 6 browser targets ran interleaved in one session: 5 CPU runs per test and 3 fresh-tab OS memory runs per workload (`vmmap --summary` `Physical footprint`, matching Activity Monitor's Memory column), medians reported.
- **Server machine: Linux ARM64 (Hetzner Cloud CAX21, 4-vCPU Ampere Neoverse-N1, 8 GB RAM).** Ran all single-core server tests (Blood `0.0.30` vs Bun `1.4.4`), plus a secondary Linux ARM64 Chromium `158.0.8127.36` browser cross-check noted in footnotes below.
- **Build settings:** Bite apps and servers used full optimizations (`bite build --full`, plus a `wasm-opt` size pass matching the Rust WebAssembly builds). Competing browser builds are the official keyed builds from `krausest/js-framework-benchmark`. All targets passed keyed DOM identity checks before timing.

---

## 1. Browser DOM speed (`js-framework-benchmark`, keyed)

Measured in **macOS ARM64 (Apple M5) Google Chrome 159**, 5 runs per test (click to paint). Lower is better. Ratios use `vanillajs-lite` (`1.000x`, hand-written JS baseline, not a framework) as the reference.

### Apple M5 macOS Chrome 159 summary (6 targets)

**Bite (`v0.0.30.8`)** finishes first overall at **`0.957x`** (`-4.3%` vs `vanillajs-lite`), ahead of Solid 2 (`1.006x`, `-4.9%`), Leptos (`1.023x`, `-6.5%`), Dioxus (`1.039x`, `-7.9%`), and React 19 (`1.217x`, `-21.3%`). All 6 targets ran interleaved in the same session.

| Framework | Language | vs `vanillajs-lite` (baseline) | Bite vs framework |
|---|---|---:|---:|
| **Bite** (`v0.0.30.8`) *(winner)* | Blood -> WASM | **-4.3% (0.957x)** | -- |
| `vanillajs-lite` *(reference, not a framework)* | JS | baseline (1.000x) | -4.3% |
| Solid 2 (`2.0.6`) | JS | +0.6% (1.006x) | **-4.9%** |
| Leptos (`0.7`) | Rust -> WASM | +2.3% (1.023x) | **-6.5%** |
| Dioxus (`0.7.2`) | Rust -> WASM | +3.9% (1.039x) | **-7.9%** |
| React `19.3.1` | JS | +21.7% (1.217x) | **-21.3%** |

### Apple M5 macOS Chrome 159 per-test medians (`runs=5`, click to paint)

Bold marks the fastest real framework on each test (excluding the hand-written `vanillajs-lite` reference).

| Test | `vanilla` | Bite | Solid 2 | Leptos | Dioxus | React 19 |
|---|---:|---:|---:|---:|---:|---:|
| Create 1,000 rows | 44.0 ms | **40.2 ms** | 49.1 ms | 51.5 ms | 51.1 ms | 49.4 ms |
| Replace 1,000 rows | 40.2 ms | 41.3 ms | 45.8 ms | **35.6 ms** | 48.3 ms | 47.0 ms |
| Update every 10th | 40.1 ms | 37.5 ms | 40.7 ms | **36.6 ms** | 40.1 ms | 41.3 ms |
| Select row | 28.0 ms | 24.4 ms | 26.6 ms | 25.2 ms | **23.1 ms** | 24.7 ms |
| Swap two rows | 38.7 ms | 36.7 ms | 38.0 ms | 37.5 ms | **35.6 ms** | 111.8 ms |
| Remove one row | 29.3 ms | 33.9 ms | **29.5 ms** | 34.2 ms | 33.8 ms | 34.8 ms |
| Create 10,000 rows | 207.4 ms | 223.9 ms | **213.4 ms** | 252.3 ms | 241.3 ms | 310.5 ms |
| Append 1,000 rows | 48.8 ms | 46.0 ms | 48.0 ms | 48.3 ms | 45.6 ms | **44.7 ms** |
| Clear 1,000 rows | 38.4 ms | **30.2 ms** | 33.1 ms | 40.7 ms | 40.8 ms | 39.9 ms |

*Linux ARM64 footnote (Chromium 158, `v0.0.30.7`, 5 runs):* On the slower Linux ARM server CPU, script time is a larger share of each frame and Bite finished first among real frameworks at `1.026x`, ahead of Solid 2 (`1.066x`, `-3.8%`), Dioxus (`1.122x`, `-8.6%`), Leptos (`1.212x`, `-15.4%`), and React 19 (`1.620x`, `-36.7%`).

---

## 2. Browser tab memory (real OS process RAM)

Values are the renderer process **Physical footprint** on **Apple M5 macOS Chrome 159** (`vmmap --summary`, matching Activity Monitor's Memory column) after garbage collection (median of 3 fresh tabs per workload). Lower is better. Percentages compare against **Solid 2**; `vanillajs-lite` is listed as a non-framework reference.

**Bite (`v0.0.30.8`)** uses the least RAM among real frameworks at both 1,000 rows (**40.2 MB**, `-0.2%` vs Solid 2) and 10,000 rows (**183.1 MB**, `-3.7%` vs Solid 2's `190.1 MB`, `-13.6%` vs React 19, `-14.8%` vs Leptos, and `-16.5%` vs Dioxus). **Solid 2** uses less RAM when idle (`17.4 MB` vs Bite's `19.1 MB`) and after 5x clear (`29.5 MB` vs `32.6 MB`).

| Framework | Language | Idle | 1,000 rows | 10,000 rows | After 5x clear |
|---|---|---:|---:|---:|---:|
| `vanillajs-lite` *(reference, not a framework)* | JS | -2.9% (16.9 MB) | -12.9% (35.1 MB) | -10.1% (170.9 MB) | -11.9% (26.0 MB) |
| **Bite** (`v0.0.30.8`) | Blood -> WASM | +9.8% (19.1 MB) | **-0.2% (40.2 MB)** | **-3.7% (183.1 MB)** | +10.5% (32.6 MB) |
| **Solid 2** (`2.0.6`) *(baseline)* | JS | **17.4 MB** | 40.3 MB | 190.1 MB | **29.5 MB** |
| React `19.3.1` | JS | +11.5% (19.4 MB) | +7.9% (43.5 MB) | +11.4% (211.8 MB) | +12.5% (33.2 MB) |
| Leptos (`0.7`) | Rust -> WASM | +8.0% (18.8 MB) | +9.9% (44.3 MB) | +13.0% (214.9 MB) | +18.3% (34.9 MB) |
| Dioxus (`0.7.2`) | Rust -> WASM | +11.5% (19.4 MB) | +8.7% (43.8 MB) | +15.4% (219.3 MB) | +26.8% (37.4 MB) |

**Measurement note:** The standard `js-framework-benchmark` memory test calls `performance.measureUserAgentSpecificMemory()`. In Chromium, that API omits `WebAssembly.Memory` (filling a 16 MB WebAssembly heap changed its reading by 0.0003 MB, whereas a 16 MB JS `ArrayBuffer` added 16.00 MB). Reading OS process memory (`Physical footprint` on macOS, `Private_Dirty` on Linux) counts DOM nodes, JS heap, WebAssembly linear memory, and compiled code together. At 10,000 rows, Bite's WebAssembly linear memory is `11.1 MB` (down from `17.8 MB` in `v0.0.30.7`, compared to `16.8 MB` in Leptos and `31.5 MB` in Dioxus).

*Linux ARM64 footnote (Chromium 158, `v0.0.30.7`, `Private_Dirty`):* Same framework ranking at 10,000 rows: Solid 2 `160.7 MB`, Bite `163.5 MB` (`+1.7%`), Leptos `180.9 MB` (`+12.6%`), React 19 `183.6 MB` (`+14.2%`), Dioxus `187.9 MB` (`+16.9%`).

---

## 3. Transfer and bundle sizes

All Brotli sizes use `brotli -q 11`. Every WebAssembly row sums the `.wasm` module and its JavaScript host or glue (`host/bite.min.js` for Bite).

### Framework comparison (keyed table app, plus Bite Hello World)

Bite's Hello World floor is **44.3 KB** Brotli (31.8 KB WASM + 12.5 KB JS host), so tiny apps cannot beat VanillaJS or Solid 2. On the keyed table app, Bite's `.wasm` binary (37.3 KB) is smaller than Leptos (46.1 KB) and Dioxus (106.8 KB); total transfer with the JS host is **49.8 KB** (`-13.8%` vs React 19, `-57.2%` vs Dioxus, and within `0.5 KB` of Leptos).

| App | Language | Raw | Brotli (`-q 11`) | Breakdown |
|---|---|---:|---:|---|
| `vanillajs-lite` *(reference, not a framework)* | JS | 2.3 KB | **1.0 KB** | `Main.js` (993 B) |
| **Solid 2** (`2.0.6`) | JS | 56.9 KB | **20.0 KB** | `main.js` (20,015 B) |
| **Bite Hello World** (`v0.0.30.8`) | Blood -> WASM | 117.0 KB | **44.3 KB** | 31.8 KB WASM + 12.5 KB host JS |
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
