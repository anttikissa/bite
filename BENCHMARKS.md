# Bite Benchmarks

Full browser and server benchmark data for Bite `v0.0.28.11` on Blood `0.0.28` (measured 2026-12-31).

## Key takeaways

1. **Solid 2-class DOM speed with lower browser memory.** Bite matches Solid 2 on the keyed table benchmark (2.3% faster on Linux Chromium, 4.1% faster on macOS Chrome; both leads are small enough to vary between runs). It is 35.8% (Linux) and 22.0% (macOS) faster than React 19, and uses less browser RAM than both (33.0% less than Solid 2 and 57.4% less than React 19 at 1,000 rows).
2. **One server core goes much further.** On a single ARM core, Bite uses 84.1% less idle RAM than Bun, handles 1,000 live SQLite+SSE users at 3.4 ms p99 in 21.1 MB RAM (-81.2% latency, -58.8% RAM vs Bun), and holds 35,000 live HTTP connections in 8.4 MB RAM with zero drops.
3. **Initial download size is the tradeoff.** On the same keyed table app, Bite transfers 51.8 KB Brotli (10.3% smaller than React 19 at 57.8 KB, 2.6x Solid 2 at 20.0 KB). Bite's minimal Hello World floor is 45.1 KB Brotli, because every app ships Blood's freestanding WASM runtime plus the 11.6 KB JS host.

## Test environment

- **Bite / Blood:** Bite `v0.0.28.11`, Blood `0.0.28`, fully optimized builds: WASM with `--opt z --lto full` and `wasm-opt -Oz`, servers with `--opt 3 --lto full`. Zero WASM imports, pre-minified `host/bite.min.js`.
- **Browser frameworks:** `vanillajs-lite` (`1.000x` baseline), Solid 2 (`solid-js 2.0.6`, `@solidjs/web 2.0.6`, official `solid-next` keyed implementation), React `19.3.1` (`react-hooks` keyed implementation).
- **Browsers:** macOS Google Chrome `159.0.8154.113` and Linux Chromium `158.0.8127.36` (5 runs per test, median reported; keyed DOM identity checks passed on all four targets). The Mac ran other work during the test, with a load average of about 5 on 10 CPUs.
- **Server machine:** Hetzner Cloud CAX21 (4 vCPU ARM64 Ampere Neoverse-N1, 8 GB RAM, Linux), single-core server process comparing Blood `0.0.28` (`pkg/http` + `sql.sqlite`) against Bun `1.4.4` (`Bun.serve` + `bun:sqlite`).

---

## 1. Browser DOM speed (`js-framework-benchmark`, keyed)

Lower is better. Ratios use `vanillajs-lite` (`1.000x`) as the baseline. Each cell in the per-test tables shows median total time (and script time in parentheses).

### Geometric mean summary

| Browser | Winner | `vanillajs-lite` (baseline) | Solid 2 (`2.0.6`) | Bite (`v0.0.28.11`) | React `19.3.1` |
|---|---|---|---|---|---|
| Linux Chromium 158 | **`vanillajs-lite`** | **1.000x** | +15.1% (1.151x) | +12.5% (1.125x) | +75.3% (1.753x) |
| macOS Chrome 159 | Tie: Bite and `vanillajs-lite` | 1.000x | +4.2% (1.042x) | -0.1% (0.999x) | +28.1% (1.281x) |

Bite is **2.3%** faster than Solid 2 on Linux Chromium and **4.1%** faster on macOS Chrome, and wins 7 of 9 tests on each. Against React 19, Bite is **35.8%** faster on Linux and **22.0%** faster on macOS. Bite's weakest result is appending 1,000 rows on Linux, where it is 29.8% slower than Solid 2.

### Linux Chromium 158 (per-test medians, `runs=5`)

| Test | Bite vs Solid 2 | `vanillajs-lite` | Solid 2 (`2.0.6`) | Bite (`v0.0.28.11`) | React `19.3.1` |
|---|---:|---:|---:|---:|---:|
| `01_run1k` (create 1,000 rows) | **-11.5%** | 193.2 ms (9.3) | 203.8 ms (25.1) | **180.3 ms (17.2)** | 235.2 ms (45.1) |
| `02_replace1k` (replace 1,000 rows) | **-14.3%** | 192.7 ms (19.7) | 224.6 ms (48.5) | **192.4 ms (29.3)** | 254.3 ms (83.0) |
| `03_update10th1k` (update every 10th) | **-12.6%** | 120.5 ms (3.3) | 137.5 ms (6.2) | **120.2 ms (6.5)** | 158.4 ms (17.0) |
| `04_select1k` (select row) | **-1.9%** | 32.8 ms (0.9) | 47.9 ms (3.2) | **47.0 ms (1.6)** | 58.2 ms (9.6) |
| `05_swap1k` (swap two rows) | **-3.6%** | 92.8 ms (1.3) | 104.1 ms (2.5) | **100.4 ms (2.9)** | 924.6 ms (150.0) |
| `06_remove1k` (remove one row) | **-2.9%** | 76.4 ms (0.5) | 83.9 ms (1.9) | **81.5 ms (1.1)** | 88.2 ms (4.1) |
| `07_create10k` (create 10,000 rows) | **-2.1%** | 1,450.1 ms (77.0) | 1,647.1 ms (230.9) | **1,612.1 ms (135.1)** | 2,169.4 ms (698.5) |
| `08_append1k` (append 1,000 rows) | +29.8% | 193.0 ms (9.3) | **208.7 ms (24.2)** | 270.8 ms (26.0) | 245.8 ms (65.3) |
| `09_clear1k` (clear 1,000 rows) | +5.5% | 86.8 ms (48.9) | **99.0 ms (57.1)** | 104.4 ms (60.9) | 165.1 ms (130.6) |

### macOS Google Chrome 159 (per-test medians, `runs=5`)

| Test | Bite vs Solid 2 | `vanillajs-lite` | Solid 2 (`2.0.6`) | Bite (`v0.0.28.11`) | React `19.3.1` |
|---|---:|---:|---:|---:|---:|
| `01_run1k` (create 1,000 rows) | **-1.1%** | 47.6 ms (1.2) | 45.3 ms (2.2) | **44.8 ms (3.0)** | 43.7 ms (5.1) |
| `02_replace1k` (replace 1,000 rows) | **-20.7%** | 39.2 ms (2.8) | 48.9 ms (4.4) | **38.8 ms (5.6)** | 47.1 ms (8.3) |
| `03_update10th1k` (update every 10th) | **-3.9%** | 43.6 ms (0.1) | 44.0 ms (1.3) | **42.3 ms (1.3)** | 43.7 ms (3.3) |
| `04_select1k` (select row) | **-2.9%** | 27.7 ms (0.1) | 24.0 ms (0.5) | **23.3 ms (0.3)** | 27.2 ms (2.0) |
| `05_swap1k` (swap two rows) | **-11.3%** | 40.4 ms (0.6) | 44.3 ms (0.5) | **39.3 ms (0.5)** | 112.2 ms (15.8) |
| `06_remove1k` (remove one row) | **-5.7%** | 28.8 ms (0.1) | 29.6 ms (0.5) | **27.9 ms (0.1)** | 33.1 ms (1.0) |
| `07_create10k` (create 10,000 rows) | +4.8% | 207.5 ms (11.8) | **224.7 ms (22.3)** | 235.4 ms (29.5) | 322.5 ms (133.0) |
| `08_append1k` (append 1,000 rows) | +6.9% | 47.6 ms (1.2) | **45.1 ms (2.7)** | 48.2 ms (4.0) | 59.5 ms (6.7) |
| `09_clear1k` (clear 1,000 rows) | **-0.8%** | 31.4 ms (6.6) | 38.1 ms (8.5) | **37.8 ms (8.5)** | 43.4 ms (12.1) |

---

## 2. Browser memory (`js-framework-benchmark`, keyed)

Measured in macOS Google Chrome 159 (Linux Chromium 158 matched within 0.01 MB on every workload). Lower is better. Percentage differences in the framework columns use `vanillajs-lite` as the baseline.

| Workload | Winner | `vanillajs-lite` (baseline) | Solid 2 (`2.0.6`) | Bite (`v0.0.28.11`) | React `19.3.1` |
|---|---|---|---|---|---|
| Idle (`ready`) | **`vanillajs-lite`** | **0.47 MB** (heap 0.50 MB, 100 DOM) | +36.2% (0.64 MB, heap 0.62 MB) | +36.2% (0.64 MB, heap 0.61 MB) | +142.6% (1.14 MB, heap 0.98 MB) |
| After 1,000 rows (`run1k`) | **`vanillajs-lite`** | **1.56 MB** (heap 0.56 MB, 11,300 DOM) | +76.9% (2.76 MB, heap 1.72 MB) | +18.6% (1.85 MB, heap 0.81 MB) | +178.2% (4.34 MB, heap 3.14 MB) |
| After 5x create/clear (`clear5x`) | **`vanillajs-lite`** | **0.55 MB** (heap 0.56 MB, 300 DOM) | +89.1% (1.04 MB, heap 1.02 MB) | +45.5% (0.80 MB, heap 0.77 MB) | +252.7% (1.94 MB, heap 1.78 MB) |

Against Solid 2, Bite uses the same RAM at idle, **33.0%** less after 1,000 rows, and **23.1%** less after 5x create/clear. Against React 19, Bite uses **57.4%** less RAM at 1,000 rows and **58.8%** less after 5x create/clear.

---

## 3. Transfer and bundle sizes

All Brotli sizes use `brotli -q 11`. Bite totals combine the `.wasm` module and the pre-minified production host (`host/bite.min.js`).

### Framework comparison

| App | Raw | Brotli (`-q 11`) | Breakdown |
|---|---:|---:|---|
| `vanillajs-lite` | 2,308 B (2.3 KB) | **993 B (1.0 KB)** | `Main.js` |
| Solid 2 (`2.0.6`) | 56,935 B (56.9 KB) | **20,015 B (20.0 KB)** | `main.js` |
| Bite Hello World (`v0.0.28.11`) | 118,967 B (119.0 KB) | **45,129 B (45.1 KB)** | `hello.wasm` (33,568 B) + `bite.min.js` (11,561 B) |
| Bite Benchmark (`v0.0.28.11`) | 138,220 B (138.2 KB) | **51,840 B (51.8 KB)** | `bench.wasm` (40,279 B) + `bite.min.js` (11,561 B) |
| React `19.3.1` (`react-hooks`) | 214,764 B (214.8 KB) | **57,790 B (57.8 KB)** | `main.js` |

### Bite host and example WASM sizes (Blood `0.0.28`, default `bite build`)

The default build is faster to make than the fully optimized build above, and its files are larger.

| Artifact | Raw | Brotli (`-q 11`) |
|---|---:|---:|
| `host/bite.min.js` (prod host, shared & cached) | 31,488 B (31.5 KB) | 11,561 B (11.6 KB) |
| `host/bite.js` (dev host, unminified) | 75,745 B (75.7 KB) | 19,901 B (19.9 KB) |
| `hello.wasm` (minimal app) | 105,022 B (105.0 KB) | 36,925 B (36.9 KB) |
| `todo.wasm` (TodoMVC) | 141,195 B (141.2 KB) | 47,310 B (47.3 KB) |
| `kanban.wasm` (4-column board) | 155,623 B (155.6 KB) | 51,247 B (51.2 KB) |
| `editor.wasm` (Markdown editor + undo/OT) | 180,522 B (180.5 KB) | 59,876 B (59.9 KB) |
| `auth.wasm` (Auth, sessions & devices) | 212,901 B (212.9 KB) | 68,438 B (68.4 KB) |
| `snack.wasm` (Full-featured Slack clone) | 840,501 B (840.5 KB) | 205,871 B (205.9 KB) |

---

## 4. Server performance (Hetzner Cloud CAX21, single core)

All server runs execute on one **Hetzner Cloud CAX21** (4 vCPU ARM64 Ampere Neoverse-N1, 8 GB RAM) with a single-core server process and a native C `epoll` load generator on the other cores. Both engines run identical routes, payloads, and SQLite schemas (`WAL` journal mode, `synchronous = NORMAL`). The test uses its own Slack-style API without sign-in or private messages, which the Snack example has since gained.

### 4.1 Idle HTTP server memory

Measured from `/proc/<pid>/smaps_rollup` after warming one request to `/api/slack/channels`.

| Metric | Winner | Bite (Blood `0.0.28`) | Bun `1.4.4` (baseline) |
|---|---|---|---|
| Resident set size (RSS) | **Bite (-84.1%)** | **2.9 MB** (2,992 KB) | 18.4 MB (18,800 KB) |
| Proportional set size (PSS) | **Bite (-51.7%)** | **1.8 MB** (1,879 KB) | 3.8 MB (3,888 KB) |

### 4.2 Slack-style chat workload (SQLite + multi-channel SSE)

Each simulated user holds 2 persistent TCP sockets (one API socket + one live SSE stream) and belongs to 50 channels out of 500 total (~9,800 seeded messages). Operations mix 70% new messages and thread replies, 20% reaction toggles, and 10% edits (recent and up to 24 hours old), each committed to SQLite and fanned out over SSE to every online member of that channel. Each run measures 10 seconds after ramp-up.

| Users (sockets) | Engine | p99 vs Bun | Ops/s | SSE msgs/s | p50 | p95 | p99 | Max | Peak RSS | Avg CPU | Drops / errs |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1,000 (2,000) | **Bite (Blood `0.0.28`)** | **-81.2%** | 100.1 | 31,938 | 0.60 ms | 0.98 ms | 3.38 ms | 13.45 ms | 21.1 MB | 37.1% | 0 |
| 1,000 (2,000) | Bun `1.4.4` (baseline) | baseline | 100.0 | 31,976 | 1.42 ms | 13.77 ms | 17.95 ms | 23.72 ms | 51.2 MB | 62.1% | 0 |
| 1,500 (3,000) | **Bite (Blood `0.0.28`)** | **-97.5%** | 150.0 | 70,657 | 0.83 ms | 12.49 ms | 76.79 ms | 142.33 ms | 25.8 MB | 68.3% | 0 |
| 1,500 (3,000) | Bun `1.4.4` (baseline) | baseline | 112.0 | 53,313 | 1,944.43 ms | 3,025.45 ms | 3,127.82 ms | 3,168.32 ms | 61.6 MB | 100.2% | 0 |
| 2,000 (4,000) | **Bite (Blood `0.0.28`)** | **-85.6%** | 189.5 | 113,854 | 90.56 ms | 680.56 ms | 879.76 ms | 970.37 ms | 62.5 MB | 97.5% | 0 |
| 2,000 (4,000) | Bun `1.4.4` (baseline) | baseline | 98.7 | 62,640 | 3,695.53 ms | 5,939.00 ms | 6,110.10 ms | 6,190.20 ms | 72.4 MB | 100.4% | 0 |

At 2,000 users, Bite delivers 81.8% more live SSE messages (`113.9k` vs `62.6k` msgs/s) and 1.9x the write ops/s, with 85.6% lower p99 latency and 13.6% less peak RAM. Both servers are at the limit of one core there.

### 4.3 High-concurrency HTTP keep-alive scaling

Persistent HTTP/1.1 keep-alive connections, each sending 1 `GET /api/slack/channels` request per second over a 6-second measurement window after ramp-up.

| Connections | Engine | Req/s | p50 | p95 | p99 | Max | Peak RSS | Avg CPU | Drops / errs |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 20,000 | **Bite (Blood `0.0.28`)** | 20,004 | 0.65 ms | 2.04 ms | 3.46 ms | 9.58 ms | 6.2 MB | 71.3% | 0 |
| 20,000 | Bun `1.4.4` (baseline) | 19,999 | 2.51 ms | 8.61 ms | 11.60 ms | 15.17 ms | 43.2 MB | 100.7% | 0 |
| 25,000 | Bun `1.4.4` (baseline) | 21,084 | 564.94 ms | 1,123.21 ms | 1,178.69 ms | 1,195.57 ms | 46.9 MB | 102.0% | 0 |
| 30,000 | **Bite (Blood `0.0.28`)** | 30,000 | 1.00 ms | 2.36 ms | 4.18 ms | 8.00 ms | 7.5 MB | 89.3% | 0 |
| 35,000 | **Bite (Blood `0.0.28`)** | 35,002 | 1.29 ms | 8.24 ms | 13.33 ms | 28.50 ms | 8.4 MB | 95.2% | 0 |

### 4.4 Peak single-core HTTP throughput (1,000 connections)

1,000 persistent HTTP/1.1 keep-alive connections pushed at short request intervals over a 6-second measurement window.

| Profile | Engine | Req/s | p50 | p95 | p99 | Max | Peak RSS | Avg CPU | Drops / errs |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Low-latency (`33 ms` pacing) | **Bite (Blood `0.0.28`)** | 30,305 | 0.78 ms | 2.42 ms | 4.27 ms | 9.45 ms | 3.1 MB | 80.2% | 0 |
| Peak (`25 ms` pacing) | **Bite (Blood `0.0.28`)** | 40,000 | 1.32 ms | 4.41 ms | 6.92 ms | 16.66 ms | 3.2 MB | 91.6% | 0 |
| Low-latency (`50 ms` pacing) | Bun `1.4.4` (baseline) | 20,006 | 1.83 ms | 8.26 ms | 11.34 ms | 24.44 ms | 38.8 MB | 95.7% | 0 |
| Peak (`40 ms` pacing) | Bun `1.4.4` (baseline) | 21,772 | 23.21 ms | 46.07 ms | 50.22 ms | 64.77 ms | 38.5 MB | 102.2% | 0 |

Bite completed every request at the highest load tested (40,000 req/s) at 91.6% CPU, so its limit is above that figure. Bun reached its limit at 21,772 req/s.
