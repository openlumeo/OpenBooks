# Two-VPS production measurement — 2026-12-08

## Result

The second VPS removes the old 1.6-GiB host's memory constraint from OCR execution.
Both production engine routes released the known synthetic PDF and scan exactly and
refused the altered scan. Direct warm processing on the new VPS took about **32 ms**
for a text PDF and **404 ms** for a scanned PDF at the median. The SSH tunnel adds
transport latency: about **72–78 ms** with a reused HTTP connection, or about
**200–216 ms** when the client opens a new connection for each request. The measured
scan completion rate leveled near **2.6/s** in a small closed-loop test; four clients
raised latency and queue wait without materially increasing completed requests/s.

This is a production-host synthetic-fixture measurement, not a before/after speedup
claim for real customer documents. No same-workload pre-migration latency distribution
was captured on the old host. The authenticated public website path was not measured.

## Setup and method

- Original VPS: 2 vCPUs, 1,635 MiB RAM, public Caddy ingress. Both original engines
  remain stopped for rollback. Its local ports `8765` (private inference) and `8768`
  (upload engine) forward over SSH to the second VPS.
- Second VPS: 12 vCPUs, 120,744 MiB RAM. Separate private and upload engine containers,
  each limited to 16 GiB with four `OMP_NUM_THREADS`, bound only to loopback.
- Engine identity was the same on all four routes: model weights SHA-256 prefix
  `d101e39610b7` and calibration SHA-256 prefix `b8583501dfa4`.
- Synthetic inputs: 10,561-byte text PDF; 626,655-byte scan with 14 oracle
  transactions; 626,319-byte one-cent altered scan; 3,405,221-byte PNG for the role
  endpoint. Input hashes and every timing sample are in [raw evidence](evidence/two_vps_benchmark_2026-12-08.json).
- Serial test: one warm PDF and scan, then 12 PDF and 8 scan requests per route,
  interleaved, plus one altered scan. Timing starts before HTTP send and ends after
  the final SSE response is read. The same synthetic input, model and parameter
  values were used on direct and tunneled routes.
- Concurrency test: eight scan requests at each of 1, 2 and 4 closed-loop clients,
  on the private route only. It measures completed throughput, not maximum capacity
  or an externally fixed offered rate.
- Percentiles use nearest rank. With eight scan samples, p95 and p99 are simply the
  maximum; these numbers are descriptive, not stable tail estimates.

## Serial request latency

All values are milliseconds, measured from the host named in the route. “Direct” is
loopback on the second VPS. “Tunnel” is loopback on the original VPS, forwarded to the
same second-VPS container. These requests used a fresh HTTP connection each time.

| Route | Text PDF p50 / p95, n=12 | Scan p50 / p95, n=8 | Altered scan |
| --- | ---: | ---: | ---: |
| Private direct | 31.85 / 32.73 | 404.40 / 418.79 | 385.78 |
| Private tunnel | 232.86 / 239.45 | 620.77 / 642.64 | 620.61 |
| Upload direct | 31.39 / 39.11 | 404.66 / 417.03 | 391.50 |
| Upload tunnel | 232.99 / 272.75 | 626.80 / 636.04 | 613.40 |

The direct and tunneled requests reached the same engine code. Engine histogram
deltas from the serial batches measured PDF extraction at **22.7–23.3 ms mean**,
scan extraction at **392–395 ms mean**, and parse at about **0.2 ms mean**.
Queue wait was effectively zero. These are internal process stages; they exclude
upload transport. The altered scan was excluded from those stage deltas because the
engine labels its refusal using the PDF suffix even though it performed OCR.
In this server, `extract` spans start to the `detect` marker and `parse` spans
`detect` to `balance`; the 0.2-ms `parse` value is not the full document parse time.

The original-to-second-VPS ping round trip was **41.624 ms mean** (8 pings, 0% loss).
A fresh `/v1/health` request had a **1.3 ms** direct median versus **122.3 ms**
through the tunnel (16 requests each). This is consistent with connection setup and
extra network round trips contributing substantially to fresh-connection latency.

### Reused HTTP connection

Both tests reused one connection for all 20 measured requests (10 PDF, 10 scan),
after a warm request. This is closer to a proxy with upstream connection pooling,
though the authenticated Caddy path itself was not measured.

| Route | Text PDF p50 / p95 | Scan p50 / p95 |
| --- | ---: | ---: |
| Private direct | 34.08 / 39.69 ms | 414.90 / 431.07 ms |
| Private tunnel | 106.56 / 111.58 ms | 492.77 / 508.81 ms |

With connection reuse, the tunnel added **72.48 ms** to the PDF median and
**77.87 ms** to the scan median in this sample. The fresh-connection test therefore
overstates the cost for clients that really reuse the upstream connection.

## OCR and model reading

The `/v1/roles` endpoint received the same 3.4-MB synthetic PNG eight times per
route after warmup. Every response had 119 positioned tokens and the same role
content after excluding its `inference_ms` timing field.

| Route | p50 / p95, n=8 | Extract mean | Model mean | Calibration mean | Serialization mean |
| --- | ---: | ---: | ---: | ---: | ---: |
| Direct | 418.25 / 465.07 ms | 392.3 ms | 14.3 ms | 1.3 ms | 5.0 ms |
| Tunnel, fresh connection | 710.70 / 722.07 ms | 392.8 ms | 15.5 ms | 1.3 ms | 5.0 ms |

The model forward path is small relative to OCR extraction on this image. The PNG
role output has no external label oracle, so this check establishes response
stability and positioned-token presence, not role-label accuracy on real documents.

## Small concurrency check

Each cell used eight exact-oracle scans. No requests failed or were refused. Rates
include client and network time and are only for this small closed-loop workload.

| Clients | Direct completed/s | Direct p95 | Tunnel completed/s | Tunnel p95 | Direct / tunnel mean queue wait |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 2.47 | 420 ms | 1.60 | 649 ms | 0 / 0 ms |
| 2 | 2.63 | 805 ms | 2.47 | 1,020 ms | 0 / 0 ms |
| 4 | 2.63 | 1,854 ms | 2.50 | 2,465 ms | 527 / 424 ms |

The near-flat completed rate from two to four clients and rising queue time point
to a per-container scan-processing limit in this configuration. The test did not
establish the cause or a safe maximum production rate. More VPS memory alone will
not fix this observed throughput plateau.

## Correctness, resources and security

- Serial routes: 52/52 PDF runs released the expected 10 transactions; 36/36 scans
  released the exact 14 transaction fields with positioned date, amount and balance
  evidence; 4/4 altered scans refused with `BALANCE_MISMATCH`. These counts include
  one warm request of each valid kind per route. The concurrency check added 48/48
  exact scans. This is synthetic coverage, not field accuracy on bank-issued scans.
- After the tests, the original VPS had 1,186 MiB memory available and 148 MiB swap
  used; its disk was 78% used with 14 GiB free. The second VPS had 116,401 MiB
  available, zero swap used and 602 GiB disk free (5% used).
- Container cgroup memory peaks since start were **1.56 GiB** for private inference
  and **1.17 GiB** for upload. These include cache and all requests since start, not
  just this benchmark. Neither container reported an OOM kill or restart. The engine
  health API returned model-ready and OCR-available during the tests.
- On the second VPS, both engine ports bind to `127.0.0.1`; its firewall allows only
  SSH. The original VPS exposes SSH and public HTTP(S), while its engine tunnel ports
  bind to loopback. Both SSH servers offer public-key authentication only. The
  dedicated tunnel key cannot execute shell commands and can forward only to the two
  engine ports. An unauthenticated public upload GET returned `401`.

## Before/after interpretation and open work

| Aspect | Before migration | Current state | What can be concluded |
| --- | --- | --- | --- |
| OCR host | 2 vCPUs, 1,635 MiB RAM; earlier inspection found swap use | 12 vCPUs, 120,744 MiB RAM; zero swap in this run | Much more measured memory headroom; no matched throughput baseline |
| Cold OCR history | An older single cold screenshot path took about 164 s on the original VPS | Warm role requests here took about 0.42 s direct | Different image, cache and workload conditions; no speedup ratio is valid |
| OCR word-only flag | A local two-row probe took 944 ms with layout blocks | 446 ms without blocks on that one probe; warm runs were similar | Local cold-path clue, not a production gain estimate |
| ScaleDown CDMs | Local baseline headerless refusal p50 3.86 ms | Earlier local Classify and Toolcall p50 were 1,010.60 and 1,439.19 ms; neither released the document | Remote fallback can add latency and is absent from both deployed images |
| Native inference | Existing PDFium C++ PDF handling | Same PDFium path; deployed images do not contain the local `rust_inference` module | No production Rust speed claim is supported |

The deployed images use `ocria-nano` and four CPU threads. They do **not** contain
the local ScaleDown CDM or Rust-inference modules, and neither opt-in environment
variable is set. The [earlier CDM report](CDM_REPORT.md) is a local three-sample
experiment, not production latency or cost evidence.

The next useful performance investigation is to profile scan throughput at two
clients and test a second engine worker or replica on the new host, with a fixed
arrival-rate load and real, consented scan mix. Measure Caddy's authenticated upload
flow separately; its connection reuse and authorization overhead are not captured
here. The retained-original flow still needs its encryption key and an end-to-end
storage test. Do not infer a 1,000-user capacity from this bounded synthetic run.
