# Bite Benchmarks

Full browser and server benchmark data for Bite `v0.0.30.7` on Blood `0.0.30` (measured 2027-01-01).

## Key takeaways

1. **Solid 2-class DOM speed with lower browser memory.** Bite matches Solid 2 on the keyed table benchmark (3.3% faster on Linux Chromium, 1.0% faster on macOS Chrome; both leads are small enough to vary between runs). It is 36.6% (Linux) and 25.9% (macOS) faster than React 19, and uses less browser RAM than both (32.6% less than Solid 2 and 57.1% less than React 19 at 1,000 rows).
2. **One server core goes much further.** On a single ARM core, Bite uses 84.6% less idle RAM than Bun, handles 1,000 live SQLite+SSE users at 1.5 ms p99 in 19.3 MB RAM (-90.7% latency, -61.9% RAM vs Bun), and holds 35,000 live HTTP connections in 9.6 MB RAM with zero drops.
3. **Initial download size is the tradeoff.** On the same keyed table app, Bite transfers 52.6 KB Brotli (9.0% smaller than React 19 at 57.8 KB, 2.6x Solid 2 at 20.0 KB). Bite's minimal Hello World floor is 46.1 KB Brotli, because every app ships Blood's freestanding WASM runtime plus the 12.2 KB JS host.

## Test environment

- **Bite / Blood:** Bite `v0.0.30.7`, Blood `0.0.30`, fully optimized builds: WASM with `--opt z --lto full` and `wasm-opt -Oz`, servers with `--opt 3 --lto full`. Pre-minified `host/bite.min.js`.
- **Browser frameworks:** `vanillajs-lite` (`1.000x` baseline), Solid 2 (`solid-js 2.0.6`, `@solidjs/web 2.0.6`, official `solid-next` keyed implementation), React `19.3.1` (`react-hooks` keyed implementation).
- **Browsers:** macOS Google Chrome `159.0.8154.113` and Linux Chromium `158.0.8127.36` (5 runs per test, median reported; keyed DOM identity checks passed on all four targets). The Mac ran other work during the test, with a load average of 9.1 before and 3.6 after across 10 CPUs.
- **Server machine:** Hetzner Cloud CAX21 (4 vCPU ARM64 Ampere Neoverse-N1, 8 GB RAM, Linux), single-core server process comparing Blood `0.0.30` (`pkg/http` + `sql.sqlite`) against Bun `1.4.4` (`Bun.serve` + `bun:sqlite`).

---

## 1. Browser DOM speed (`js-framework-benchmark`, keyed)

Lower is better. Ratios use `vanillajs-lite` (`1.000x`) as the baseline. Each cell in the per-test tables shows median total time (and script time in parentheses).

### Geometric mean summary

| Browser | Winner | `vanillajs-lite` (baseline) | Solid 2 (`2.0.6`) | Bite (`v0.0.30.7`) | React `19.3.1` |
|---|---|---|---|---|---|
| Linux Chromium 158 | **`vanillajs-lite`** | **1.000x** | +12.7% (1.127x) | +9.0% (1.090x) | +71.8% (1.718x) |
| macOS Chrome 159 | **`vanillajs-lite`** | **1.000x** | +5.3% (1.053x) | +4.2% (1.042x) | +40.7% (1.407x) |

Bite is **3.3%** faster than Solid 2 on Linux Chromium (winning 8 of 9 tests) and **1.0%** faster on macOS Chrome (winning 4 of 9 tests). Against React 19, Bite is **36.6%** faster on Linux and **25.9%** faster on macOS. Bite's weakest result is appending 1,000 rows on Linux, where it is 20.3% slower than Solid 2.

### Linux Chromium 158 (per-test medians, `runs=5`)

| Test | Bite vs Solid 2 | `vanillajs-lite` | Solid 2 (`2.0.6`) | Bite (`v0.0.30.7`) | React `19.3.1` |
|---|---:|---:|---:|---:|---:|
| `01_run1k` (create 1,000 rows) | **-0.7%** | 200.4 ms (9.3) | 198.5 ms (25.7) | **197.1 ms (18.0)** | 228.8 ms (42.9) |
| `02_replace1k` (replace 1,000 rows) | **-11.0%** | 204.9 ms (21.5) | 224.7 ms (48.4) | **200.0 ms (31.7)** | 262.7 ms (86.7) |
| `03_update10th1k` (update every 10th) | **-3.3%** | 128.2 ms (3.6) | 137.0 ms (6.8) | **132.5 ms (6.4)** | 151.7 ms (17.9) |
| `04_select1k` (select row) | **-10.4%** | 31.3 ms (0.8) | 42.2 ms (3.1) | **37.8 ms (1.6)** | 61.5 ms (9.4) |
| `05_swap1k` (swap two rows) | **-12.2%** | 103.6 ms (0.9) | 108.5 ms (2.6) | **95.3 ms (1.8)** | 926.1 ms (139.9) |
| `06_remove1k` (remove one row) | **-4.6%** | 84.4 ms (0.5) | 87.6 ms (2.1) | **83.6 ms (1.1)** | 92.0 ms (3.9) |
| `07_create10k` (create 10,000 rows) | **-3.7%** | 1,477.4 ms (79.7) | 1,662.1 ms (233.3) | **1,601.2 ms (147.1)** | 2,168.4 ms (665.3) |
| `08_append1k` (append 1,000 rows) | +20.3% | 195.5 ms (9.5) | **223.9 ms (25.6)** | 269.4 ms (28.2) | 258.7 ms (64.6) |
| `09_clear1k` (clear 1,000 rows) | **-1.0%** | 94.1 ms (53.5) | 126.2 ms (90.1) | **124.9 ms (79.0)** | 190.5 ms (155.6) |

### macOS Google Chrome 159 (per-test medians, `runs=5`)

| Test | Bite vs Solid 2 | `vanillajs-lite` | Solid 2 (`2.0.6`) | Bite (`v0.0.30.7`) | React `19.3.1` |
|---|---:|---:|---:|---:|---:|
| `01_run1k` (create 1,000 rows) | +3.2% | 46.9 ms (1.6) | **49.4 ms (2.8)** | 51.0 ms (4.4) | 61.9 ms (6.9) |
| `02_replace1k` (replace 1,000 rows) | +15.5% | 42.4 ms (3.5) | **40.1 ms (6.9)** | 46.3 ms (8.8) | 55.0 ms (12.1) |
| `03_update10th1k` (update every 10th) | **-7.0%** | 41.5 ms (0.7) | 47.3 ms (1.6) | **44.0 ms (2.0)** | 54.1 ms (4.8) |
| `04_select1k` (select row) | **-19.9%** | 25.7 ms (0.1) | 28.2 ms (0.8) | **22.6 ms (0.1)** | 26.9 ms (2.1) |
| `05_swap1k` (swap two rows) | +0.9% | 37.8 ms (0.5) | **42.2 ms (0.5)** | 42.6 ms (0.5) | 126.6 ms (18.9) |
| `06_remove1k` (remove one row) | +5.9% | 34.1 ms (0.1) | **35.7 ms (0.5)** | 37.8 ms (0.4) | 36.5 ms (1.1) |
| `07_create10k` (create 10,000 rows) | +3.8% | 240.4 ms (15.4) | **250.8 ms (27.2)** | 260.4 ms (37.7) | 407.5 ms (170.6) |
| `08_append1k` (append 1,000 rows) | **-2.6%** | 47.5 ms (1.5) | 52.9 ms (3.3) | **51.5 ms (5.1)** | 66.2 ms (8.9) |
| `09_clear1k` (clear 1,000 rows) | **-6.1%** | 39.8 ms (7.3) | 37.6 ms (9.5) | **35.3 ms (9.3)** | 43.4 ms (13.1) |

---

## 2. Browser memory (`js-framework-benchmark`, keyed)

Measured in macOS Google Chrome 159 (Linux Chromium 158 matched within 0.01 MB on every workload). Lower is better. Percentage differences in the framework columns use `vanillajs-lite` as the baseline.

| Workload | Winner | `vanillajs-lite` (baseline) | Solid 2 (`2.0.6`) | Bite (`v0.0.30.7`) | React `19.3.1` |
|---|---|---|---|---|---|
| Idle (`ready`) | **`vanillajs-lite`** | **0.47 MB** (heap 0.50 MB, 100 DOM) | +36.2% (0.64 MB, heap 0.62 MB) | +36.2% (0.64 MB, heap 0.61 MB) | +142.6% (1.14 MB, heap 0.98 MB) |
| After 1,000 rows (`run1k`) | **`vanillajs-lite`** | **1.56 MB** (heap 0.56 MB, 11,300 DOM) | +76.9% (2.76 MB, heap 1.72 MB) | +19.2% (1.86 MB, heap 0.81 MB) | +178.2% (4.34 MB, heap 3.14 MB) |
| After 5x create/clear (`clear5x`) | **`vanillajs-lite`** | **0.55 MB** (heap 0.56 MB, 300 DOM) | +89.1% (1.04 MB, heap 1.02 MB) | +47.3% (0.81 MB, heap 0.78 MB) | +252.7% (1.94 MB, heap 1.78 MB) |

Against Solid 2, Bite uses the same RAM at idle, **32.6%** less after 1,000 rows, and **22.1%** less after 5x create/clear. Against React 19, Bite uses **57.1%** less RAM at 1,000 rows and **58.2%** less after 5x create/clear.

---

## 3. Transfer and bundle sizes

All Brotli sizes use `brotli -q 11`. Bite totals combine the `.wasm` module and the pre-minified production host (`host/bite.min.js`).

### Framework comparison

| App | Raw | Brotli (`-q 11`) | Breakdown |
|---|---:|---:|---|
| `vanillajs-lite` | 2,308 B (2.3 KB) | **993 B (1.0 KB)** | `Main.js` |
| Solid 2 (`2.0.6`) | 56,935 B (56.9 KB) | **20,015 B (20.0 KB)** | `main.js` |
| Bite Hello World (`v0.0.30.7`) | 121,948 B (121.9 KB) | **46,145 B (46.1 KB)** | `hello.wasm` (33,957 B) + `bite.min.js` (12,188 B) |
| Bite Benchmark (`v0.0.30.7`) | 141,240 B (141.2 KB) | **52,611 B (52.6 KB)** | `bench.wasm` (40,423 B) + `bite.min.js` (12,188 B) |
| React `19.3.1` (`react-hooks`) | 214,764 B (214.8 KB) | **57,790 B (57.8 KB)** | `main.js` |

### Bite host and example WASM sizes (Blood `0.0.30`, default `bite build`)

The default build is faster to make than the fully optimized build above, and its files are larger.

| Artifact | Raw | Brotli (`-q 11`) |
|---|---:|---:|
| `host/bite.min.js` (prod host, shared & cached) | 33,357 B (33.4 KB) | 12,188 B (12.2 KB) |
| `host/bite.js` (dev host, unminified) | 78,974 B (79.0 KB) | 20,752 B (20.8 KB) |
| `hello.wasm` (minimal app) | 104,044 B (104.0 KB) | 36,740 B (36.7 KB) |
| `todo.wasm` (TodoMVC) | 134,131 B (134.1 KB) | 45,479 B (45.5 KB) |
| `kanban.wasm` (4-column board) | 149,395 B (149.4 KB) | 49,906 B (49.9 KB) |
| `editor.wasm` (Markdown editor + undo/OT) | 167,182 B (167.2 KB) | 56,612 B (56.6 KB) |
| `auth.wasm` (Auth, sessions & devices) | 204,065 B (204.1 KB) | 65,835 B (65.8 KB) |
| `snack.wasm` (Full-featured Slack clone) | 807,079 B (807.1 KB) | 193,507 B (193.5 KB) |

---

## 4. Server performance (Hetzner Cloud CAX21, single core)

All server runs execute on one **Hetzner Cloud CAX21** (4 vCPU ARM64 Ampere Neoverse-N1, 8 GB RAM) with a single-core server process and a native C `epoll` load generator on the other cores. Both engines run identical routes, payloads, and SQLite schemas (`WAL` journal mode, `synchronous = NORMAL`). The test uses its own Slack-style API without sign-in or private messages, which the Snack example has since gained.

### 4.1 Idle HTTP server memory

Measured from `/proc/<pid>/smaps_rollup` after warming one request to `/api/slack/channels`.

| Metric | Winner | Bite (Blood `0.0.30`) | Bun `1.4.4` (baseline) |
|---|---|---|---|
| Resident set size (RSS) | **Bite (-84.6%)** | **2.8 MB** (2,904 KB) | 18.4 MB (18,832 KB) |
| Proportional set size (PSS) | **Bite (-50.7%)** | **1.7 MB** (1,783 KB) | 3.5 MB (3,616 KB) |

### 4.2 Slack-style chat workload (SQLite + multi-channel SSE)

Each simulated user holds 2 persistent TCP sockets (one API socket + one live SSE stream) and belongs to 50 channels out of 500 total (~9,800 seeded messages). Operations mix 70% new messages and thread replies, 20% reaction toggles, and 10% edits (recent and up to 24 hours old), each committed to SQLite and fanned out over SSE to every online member of that channel. Each run measures 10 seconds after ramp-up.

| Users (sockets) | Engine | p99 vs Bun | Ops/s | SSE msgs/s | p50 | p95 | p99 | Max | Peak RSS | Avg CPU | Drops / errs |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1,000 (2,000) | **Bite (Blood `0.0.30`)** | **-90.7%** | 100.0 | 31,939 | 0.61 ms | 0.94 ms | 1.46 ms | 2.20 ms | 19.3 MB | 38.3% | 0 |
| 1,000 (2,000) | Bun `1.4.4` (baseline) | baseline | 100.0 | 31,991 | 1.28 ms | 13.81 ms | 15.70 ms | 18.71 ms | 50.7 MB | 62.3% | 0 |
| 1,500 (3,000) | **Bite (Blood `0.0.30`)** | **-96.2%** | 150.1 | 70,658 | 0.93 ms | 15.84 ms | 86.00 ms | 155.38 ms | 24.2 MB | 69.9% | 0 |
| 1,500 (3,000) | Bun `1.4.4` (baseline) | baseline | 122.7 | 58,580 | 1,380.01 ms | 2,137.41 ms | 2,286.45 ms | 2,336.04 ms | 59.9 MB | 100.3% | 0 |
| 2,000 (4,000) | **Bite (Blood `0.0.30`)** | **-72.7%** | 193.8 | 106,235 | 441.16 ms | 1,427.31 ms | 1,725.63 ms | 1,820.05 ms | 79.2 MB | 98.5% | 0 |
| 2,000 (4,000) | Bun `1.4.4` (baseline) | baseline | 96.4 | 60,891 | 3,790.57 ms | 6,166.68 ms | 6,321.52 ms | 6,331.46 ms | 72.5 MB | 100.3% | 0 |

At 2,000 users, Bite delivers 74.5% more live SSE messages (`106.2k` vs `60.9k` msgs/s) and 2.0x the write ops/s, with 72.7% lower p99 latency (+9.3% peak RAM). Both servers are at the limit of one core there.

### 4.3 High-concurrency HTTP keep-alive scaling

Persistent HTTP/1.1 keep-alive connections, each sending 1 `GET /api/slack/channels` request per second over a 6-second measurement window after ramp-up.

| Connections | Engine | Req/s | p50 | p95 | p99 | Max | Peak RSS | Avg CPU | Drops / errs |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 20,000 | **Bite (Blood `0.0.30`)** | 20,000 | 0.69 ms | 1.82 ms | 2.84 ms | 7.04 ms | 6.5 MB | 72.0% | 0 |
| 20,000 | Bun `1.4.4` (baseline) | 19,925 | 18.10 ms | 39.12 ms | 41.82 ms | 47.82 ms | 45.1 MB | 102.0% | 0 |
| 25,000 | Bun `1.4.4` (baseline) | 20,946 | 561.48 ms | 1,145.57 ms | 1,196.13 ms | 1,208.59 ms | 46.1 MB | 101.8% | 0 |
| 30,000 | **Bite (Blood `0.0.30`)** | 30,002 | 1.17 ms | 2.28 ms | 3.45 ms | 8.59 ms | 8.8 MB | 91.8% | 0 |
| 35,000 | **Bite (Blood `0.0.30`)** | 35,000 | 1.24 ms | 2.44 ms | 4.34 ms | 5.81 ms | 9.6 MB | 99.2% | 0 |

### 4.4 Peak single-core HTTP throughput (1,000 connections)

1,000 persistent HTTP/1.1 keep-alive connections pushed at short request intervals over a 6-second measurement window.

| Profile | Engine | Req/s | p50 | p95 | p99 | Max | Peak RSS | Avg CPU | Drops / errs |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Low-latency (`33 ms` pacing) | **Bite (Blood `0.0.30`)** | 30,300 | 0.86 ms | 2.69 ms | 4.99 ms | 11.29 ms | 3.1 MB | 82.1% | 0 |
| Peak (`25 ms` pacing) | **Bite (Blood `0.0.30`)** | 39,998 | 1.33 ms | 4.51 ms | 10.49 ms | 14.53 ms | 3.1 MB | 94.1% | 0 |
| Low-latency (`50 ms` pacing) | Bun `1.4.4` (baseline) | 20,006 | 2.07 ms | 7.21 ms | 11.71 ms | 22.20 ms | 38.8 MB | 97.2% | 0 |
| Peak (`40 ms` pacing) | Bun `1.4.4` (baseline) | 21,488 | 22.73 ms | 48.22 ms | 50.97 ms | 53.65 ms | 38.6 MB | 102.5% | 0 |

Bite completed every request at the highest load tested (39,998 req/s) at 94.1% CPU, so its limit is above that figure. Bun reached its limit at 21,488 req/s.
