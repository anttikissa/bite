# Bite Benchmarks

Full browser and server benchmark data for Bite `v0.0.27.1` on Blood `0.0.27` (measured 2026-12-30).

## Key takeaways

1. **Solid 2-class DOM speed with lower browser memory.** Bite matches Solid 2 on the keyed table benchmark (8.2% faster on Linux Chromium, 6.0% slower on macOS Chrome), runs well ahead of React 19 on both, and uses less browser RAM than both (33.0% less than Solid 2 and 57.4% less than React 19 at 1,000 rows).
2. **One server core goes much further.** On a single ARM core, Bite uses 85.0% less idle RAM than Bun, handles 1,000 live SQLite+SSE users at 2.2 ms p99 in 18.5 MB RAM (-88.8% latency, -63.0% RAM vs Bun), and holds 35,000 live HTTP connections in 8.2 MB RAM with zero drops.
3. **Initial download size is the tradeoff.** On the same keyed table app, Bite transfers 50.1 KB Brotli (13.2% smaller than React 19 at 57.8 KB, 2.5x Solid 2 at 20.0 KB). Bite's minimal Hello World floor is 43.4 KB Brotli, because every app ships Blood's freestanding WASM runtime plus the 11.2 KB JS host.

## Test environment

- **Bite / Blood:** Bite `v0.0.27.1`, Blood `0.0.27`, WASM post-processed with `wasm-opt -Oz`, zero WASM imports, pre-minified `host/bite.min.js`.
- **Browser frameworks:** `vanillajs-lite` (`1.000x` baseline), Solid 2 (`solid-js 2.0.6`, `@solidjs/web 2.0.6`, official `solid-next` keyed implementation), React `19.3.1` (`react-hooks` keyed implementation).
- **Browsers:** macOS Google Chrome `159.0.8154.113` and Linux Chromium `158.0.8127.36` (5 runs per test, median reported; keyed DOM identity checks passed on all four targets).
- **Server machine:** Hetzner Cloud CAX21 (4 vCPU ARM64 Ampere Neoverse-N1, 8 GB RAM, Linux), single-core server process comparing Blood `0.0.27` (`pkg/http` + `sql.sqlite`) against Bun `1.4.4` (`Bun.serve` + `bun:sqlite`).

---

## 1. Browser DOM speed (`js-framework-benchmark`, keyed)

Lower is better. Ratios use `vanillajs-lite` (`1.000x`) as the baseline. Each cell in the per-test tables shows median total time (and script time in parentheses).

### Geometric mean summary

| Browser | Winner | `vanillajs-lite` (baseline) | Solid 2 (`2.0.6`) | Bite (`v0.0.27.1`) | React `19.3.1` |
|---|---|---|---|---|---|
| Linux Chromium 158 | **`vanillajs-lite`** | **1.000x** | +11.6% (1.116x) | **+2.5% (1.025x)** | +64.4% (1.644x) |
| macOS Chrome 159 | **`vanillajs-lite`** | **1.000x** | +3.9% (1.039x) | +10.1% (1.101x) | +30.4% (1.304x) |

Among frameworks, Bite beats Solid 2 by **8.2%** on Linux Chromium (winning 8 of 9 tests and all 9 script times) and is **37.7%** faster than React 19. On macOS Chrome, Bite lands **6.0%** behind Solid 2 and is **15.6%** faster than React 19.

### Linux Chromium 158 (per-test medians, `runs=5`)

| Test | Bite vs Solid 2 | `vanillajs-lite` | Solid 2 (`2.0.6`) | Bite (`v0.0.27.1`) | React `19.3.1` |
|---|---:|---:|---:|---:|---:|
| `01_run1k` (create 1,000 rows) | **-8.4%** | 192.2 ms (9.2) | 214.4 ms (27.1) | **196.5 ms (16.7)** | 221.2 ms (43.1) |
| `02_replace1k` (replace 1,000 rows) | **-10.8%** | 195.5 ms (21.3) | 221.3 ms (48.1) | **197.4 ms (28.9)** | 259.5 ms (83.8) |
| `03_update10th1k` (update every 10th) | **-9.6%** | 132.5 ms (3.9) | 145.4 ms (7.9) | **131.5 ms (7.1)** | 157.7 ms (18.7) |
| `04_select1k` (select row) | **-17.5%** | 41.9 ms (0.5) | 54.9 ms (3.4) | **45.3 ms (1.9)** | 66.0 ms (10.4) |
| `05_swap1k` (swap two rows) | **-9.3%** | 103.9 ms (1.7) | 113.4 ms (2.7) | **102.8 ms (2.1)** | 1,003.0 ms (162.7) |
| `06_remove1k` (remove one row) | **-9.0%** | 80.8 ms (0.5) | 89.0 ms (1.9) | **81.0 ms (1.1)** | 92.1 ms (4.9) |
| `07_create10k` (create 10,000 rows) | **-4.3%** | 1,509.1 ms (81.5) | 1,676.3 ms (229.0) | **1,604.4 ms (139.8)** | 2,162.6 ms (692.1) |
| `08_append1k` (append 1,000 rows) | **-5.6%** | 253.8 ms (15.1) | 219.1 ms (25.4) | **206.9 ms (18.7)** | 255.6 ms (64.4) |
| `09_clear1k` (clear 1,000 rows) | +1.8% | 100.7 ms (54.1) | **129.6 ms (86.9)** | 132.0 ms (84.2) | 194.5 ms (147.4) |

### macOS Google Chrome 159 (per-test medians, `runs=5`)

| Test | Bite vs Solid 2 | `vanillajs-lite` | Solid 2 (`2.0.6`) | Bite (`v0.0.27.1`) | React `19.3.1` |
|---|---:|---:|---:|---:|---:|
| `01_run1k` (create 1,000 rows) | **-1.7%** | 45.0 ms (1.2) | 45.9 ms (2.2) | **45.1 ms (3.0)** | 45.5 ms (5.1) |
| `02_replace1k` (replace 1,000 rows) | +20.0% | 39.6 ms (2.6) | **41.1 ms (4.3)** | 49.3 ms (5.0) | 47.3 ms (7.8) |
| `03_update10th1k` (update every 10th) | **-6.3%** | 37.5 ms (0.5) | 38.0 ms (1.2) | **35.6 ms (1.1)** | 39.1 ms (3.0) |
| `04_select1k` (select row) | +7.4% | 27.4 ms (0.1) | **24.2 ms (0.2)** | 26.0 ms (0.1) | 33.8 ms (2.2) |
| `05_swap1k` (swap two rows) | +18.3% | 36.0 ms (0.6) | **34.5 ms (0.6)** | 40.8 ms (0.1) | 115.8 ms (15.9) |
| `06_remove1k` (remove one row) | +2.4% | 27.4 ms (0.1) | **29.1 ms (0.5)** | 29.8 ms (0.2) | 33.9 ms (1.0) |
| `07_create10k` (create 10,000 rows) | +10.6% | 218.8 ms (11.2) | **208.5 ms (21.3)** | 230.7 ms (28.6) | 322.0 ms (132.8) |
| `08_append1k` (append 1,000 rows) | +11.8% | 38.8 ms (1.1) | **49.8 ms (2.5)** | 55.7 ms (3.6) | 50.7 ms (6.3) |
| `09_clear1k` (clear 1,000 rows) | **-5.5%** | 33.4 ms (6.4) | 40.1 ms (8.4) | **37.9 ms (7.9)** | 30.6 ms (11.8) |

---

## 2. Browser memory (`js-framework-benchmark`, keyed)

Measured in macOS Google Chrome 159 (Linux Chromium 158 matched within 0.01 MB on every workload). Lower is better. Percentage differences in the framework columns use `vanillajs-lite` as the baseline.

| Workload | Winner | `vanillajs-lite` (baseline) | Solid 2 (`2.0.6`) | Bite (`v0.0.27.1`) | React `19.3.1` |
|---|---|---|---|---|---|
| Idle (`ready`) | **`vanillajs-lite`** | **0.47 MB** (heap 0.50 MB, 100 DOM) | +36.2% (0.64 MB, heap 0.62 MB) | **+34.0% (0.63 MB, heap 0.61 MB)** | +142.6% (1.14 MB, heap 0.98 MB) |
| After 1,000 rows (`run1k`) | **`vanillajs-lite`** | **1.56 MB** (heap 0.56 MB, 11,300 DOM) | +76.9% (2.76 MB, heap 1.72 MB) | **+18.6% (1.85 MB, heap 0.80 MB)** | +178.2% (4.34 MB, heap 3.14 MB) |
| After 5x create/clear (`clear5x`) | **`vanillajs-lite`** | **0.55 MB** (heap 0.56 MB, 300 DOM) | +89.1% (1.04 MB, heap 1.02 MB) | **+43.6% (0.79 MB, heap 0.76 MB)** | +252.7% (1.94 MB, heap 1.78 MB) |

Against Solid 2, Bite uses **1.6%** less RAM at idle, **33.0%** less after 1,000 rows, and **24.0%** less after 5x create/clear. Against React 19, Bite uses **57.4%** less RAM at 1,000 rows and **59.3%** less after 5x create/clear.

---

## 3. Transfer and bundle sizes

All Brotli sizes use `brotli -q 11`. Bite totals combine the `.wasm` module and the pre-minified production host (`host/bite.min.js`).

### Framework comparison

| App | Raw | Brotli (`-q 11`) | Breakdown |
|---|---:|---:|---|
| `vanillajs-lite` | 2,308 B (2.3 KB) | **993 B (1.0 KB)** | `Main.js` |
| Solid 2 (`2.0.6`) | 56,935 B (56.9 KB) | **20,015 B (20.0 KB)** | `main.js` |
| Bite Hello World (`v0.0.27.1`) | 113,875 B (113.9 KB) | **43,378 B (43.4 KB)** | `hello.wasm` (32,207 B) + `bite.min.js` (11,171 B) |
| Bite Benchmark (`v0.0.27.1`) | 133,100 B (133.1 KB) | **50,140 B (50.1 KB)** | `bench.wasm` (38,969 B) + `bite.min.js` (11,171 B) |
| React `19.3.1` (`react-hooks`) | 214,764 B (214.8 KB) | **57,790 B (57.8 KB)** | `main.js` |

### Bite host and example WASM sizes (Blood `0.0.27`, `wasm-opt -Oz`)

| Artifact | Raw | Brotli (`-q 11`) |
|---|---:|---:|
| `host/bite.min.js` (prod host, shared & cached) | 31,529 B (31.5 KB) | 11,227 B (11.2 KB) |
| `host/bite.js` (dev host, unminified) | 74,760 B (74.8 KB) | 19,395 B (19.4 KB) |
| `hello.wasm` (minimal app) | 82,490 B (82.5 KB) | 32,207 B (32.2 KB) |
| `todo.wasm` (TodoMVC) | 106,855 B (106.9 KB) | 40,623 B (40.6 KB) |
| `kanban.wasm` (4-column board) | 120,158 B (120.2 KB) | 44,571 B (44.6 KB) |
| `editor.wasm` (Markdown editor + undo/OT) | 149,966 B (150.0 KB) | 55,024 B (55.0 KB) |
| `auth.wasm` (Auth, sessions & devices) | 179,678 B (179.7 KB) | 63,236 B (63.2 KB) |
| `slack.wasm` (Full-featured Slack clone) | 458,900 B (458.9 KB) | 133,470 B (133.5 KB) |

---

## 4. Server performance (Hetzner Cloud CAX21, single core)

All server runs execute on one **Hetzner Cloud CAX21** (4 vCPU ARM64 Ampere Neoverse-N1, 8 GB RAM) with a single-core server process and a native C `epoll` load generator on the other cores. Both engines run identical routes, payloads, and SQLite schemas (`WAL` journal mode, `synchronous = NORMAL`).

### 4.1 Idle HTTP server memory

Measured from `/proc/<pid>/smaps_rollup` after warming one request to `/api/slack/channels`.

| Metric | Winner | Bite (Blood `0.0.27`) | Bun `1.4.4` (baseline) |
|---|---|---|---|
| Resident set size (RSS) | **Bite (-85.0%)** | **2.8 MB** (2,816 KB) | 18.3 MB (18,728 KB) |
| Proportional set size (PSS) | **Bite (-61.8%)** | **1.6 MB** (1,628 KB) | 4.2 MB (4,259 KB) |

### 4.2 Realistic Slack workload (SQLite + multi-channel SSE)

Each simulated user holds 2 persistent TCP sockets (one API socket + one live SSE stream) and belongs to 50 channels out of 500 total (~9,800 seeded messages). Operations mix 70% new messages and thread replies, 20% reaction toggles, and 10% edits (recent and up to 24 hours old), each committed to SQLite and fanned out over SSE to every online member of that channel. Each run measures 10 seconds after ramp-up.

| Users (sockets) | Engine | Ops/s | SSE msgs/s | p50 | p95 | p99 | Max | Peak RSS | Avg CPU | Errors |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **1,000** (2,000) | **Bite (Blood `0.0.27`)** | 100.1 | 31,939 | **0.64 ms** | **1.15 ms** | **2.24 ms** (-88.8%) | **4.65 ms** | **18.5 MB** (-63.0%) | **38.8%** | 0 |
| 1,000 (2,000) | Bun `1.4.4` (baseline) | 100.1 | 31,990 | 2.30 ms | 14.80 ms | 20.07 ms | 25.35 ms | 50.2 MB | 69.7% | 0 |
| **1,500** (3,000) | **Bite (Blood `0.0.27`)** | **149.8** | **70,477** (+22.9%) | **2.60 ms** | **153.5 ms** | **291.2 ms** (-88.2%) | **335.4 ms** | **28.0 MB** (-53.0%) | **74.8%** | 0 |
| 1,500 (3,000) | Bun `1.4.4` (baseline) | 120.9 | 57,338 | 1,483.6 ms | 2,330.5 ms | 2,472.0 ms | 2,490.6 ms | 59.5 MB | 100.2% | 0 |
| **2,000** (4,000) | **Bite (Blood `0.0.27`)** | **171.5** | **95,162** (+92.0%) | **800.4 ms** | **2,341.4 ms** | **2,661.9 ms** (-63.9%) | **2,746.6 ms** | 114.3 MB | **98.0%** | 0 |
| 2,000 (4,000) | Bun `1.4.4` (baseline) | 77.4 | 49,552 | 4,452.0 ms | 7,151.4 ms | 7,371.5 ms | 7,459.1 ms | 67.3 MB | 100.2% | 0 |

At 2,000 users, Bite delivers nearly double the live SSE throughput (`95.2k` vs `49.6k` msgs/s) with 2.2x the write ops/s and 63.9% lower p99 latency; the higher peak RSS at 2,000 users comes from larger in-flight SSE send buffers under burst fanout.

### 4.3 High-concurrency HTTP keep-alive scaling

Persistent HTTP/1.1 keep-alive connections, each sending 1 `GET /api/slack/channels` request per second over a 6-second measurement window after ramp-up.

| Connections | Engine | Req/s | p50 | p95 | p99 | Max | Peak RSS | Avg CPU | Drops / errs |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **20,000** | **Bite (Blood `0.0.27`)** | **20,001** | **0.76 ms** | **1.99 ms** | **4.04 ms** (-95.4%) | **12.47 ms** | **5.9 MB** (-86.8%) | **78.5%** | 0 |
| 20,000 | Bun `1.4.4` (baseline) | 19,889 | 69.41 ms | 85.37 ms | 87.34 ms | 88.87 ms | 44.9 MB | 102.2% | 0 |
| 25,000 | Bun `1.4.4` (saturated) | 20,129 | 631.52 ms | 1,171.35 ms | 1,252.61 ms | 1,294.23 ms | 47.0 MB | 101.5% | 0 |
| **30,000** | **Bite (Blood `0.0.27`)** | **30,000** | **1.21 ms** | **3.37 ms** | **12.50 ms** | **21.20 ms** | **7.3 MB** | **93.2%** | 0 |
| **35,000** | **Bite (Blood `0.0.27`)** | **34,677** | **47.32 ms** | **53.34 ms** | **59.43 ms** | **63.09 ms** | **8.2 MB** | 100.0% | 0 |

### 4.4 Peak single-core HTTP throughput (1,000 connections)

1,000 persistent HTTP/1.1 keep-alive connections pushed at short request intervals over a 6-second measurement window.

| Profile | Engine | Req/s | p50 | p95 | p99 | Max | Peak RSS | Avg CPU | Drops / errs |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Low-latency (`33 ms` pacing) | **Bite (Blood `0.0.27`)** | **30,303** | **0.98 ms** | **3.45 ms** | **6.91 ms** | **11.39 ms** | **3.0 MB** | **87.1%** | 0 |
| Peak (`25 ms` pacing) | **Bite (Blood `0.0.27`)** | **38,242** (+80.4%) | **16.33 ms** | **24.87 ms** | **29.67 ms** (-41.7%) | **44.60 ms** | **2.9 MB** (-92.4%) | 99.8% | 0 |
| Low-latency (`50 ms` pacing) | Bun `1.4.4` (baseline) | 20,082 | 1.73 ms | 16.68 ms | 25.90 ms | 32.54 ms | 38.9 MB | 98.6% | 0 |
| Peak (`40 ms` pacing) | Bun `1.4.4` (baseline) | 21,203 | 22.87 ms | 47.37 ms | 50.91 ms | 54.19 ms | 38.6 MB | 102.7% | 0 |
