# Voice Worker

Host-side speech synthesis and receipt verification service for **Ghost on the Menu** and **Vibe Typer**.

Both launchers proxy `/voice` to this worker using `VOICE_URL` (default `http://127.0.0.1:7788`) and attach `VOICE_TOKEN` server-side so bearer credentials never reach the browser. The worker renders lines with `kokoro-onnx`, transcribes them back with `faster-whisper`, and verifies spoken content through `fx-dub` before any audio is served.

## Requirements

- Python 3.10+ with `numpy`, `soundfile`, `kokoro-onnx`, `faster-whisper`, and `fx-dub` installed
- Local Kokoro model weights directory containing `kokoro-v1.0.onnx` and `voices-v1.0.bin`

## Starting the Worker

From the repository root:

```bash
KOKORO_DIR=/path/to/kokoro pnpm voice
```

Or run `worker.py` directly:

```bash
python voice/worker.py --model /path/to/kokoro
```

When binding beyond loopback (for example `--host 0.0.0.0` for container access via `voice/compose.host.yaml`), a bearer token is required:

```bash
VOICE_TOKEN=your-secret KOKORO_DIR=/path/to/kokoro python voice/worker.py --host 0.0.0.0
```

## CLI Flags and Environment Variables

| Flag            | Environment         | Default          | Description                                                 |
| --------------- | ------------------- | ---------------- | ----------------------------------------------------------- |
| `--model`       | `KOKORO_DIR`        | required         | Directory holding `kokoro-v1.0.onnx` and `voices-v1.0.bin`  |
| `--host`        | `VOICE_HOST`        | `127.0.0.1`      | Bind address (non-loopback requires `--token`/`VOICE_TOKEN`) |
| `--port`        | `VOICE_PORT`        | `7788`           | Listen port (`1-65535`)                                     |
| `--cache`       | `VOICE_CACHE`       | `film/voice`     | Cache directory for `.wav` takes and `.receipt.json` files  |
| `--asr`         | `VOICE_ASR`         | `small.en`       | `faster-whisper` model name used for ASR verification       |
| `--device`      | `VOICE_DEVICE`      | `auto`           | Compute device (`auto`, `cpu`, or `cuda`)                   |
| `--cache-takes` | `VOICE_CACHE_TAKES` | `400`            | Maximum cached takes kept on disk before oldest eviction    |
| `--token`       | `VOICE_TOKEN`       | unset            | Bearer token required on `/stats`, `/speak`, and `/audio/*` |

## Endpoints

- `GET /health` — open liveness check (`{ ok, engine }`)
- `GET /stats` — ASR engine/device, available voices, cached take count, and counters
- `POST /speak` — synthesize and receipt-check `{ text, preset, rate, loudness, kind, max_gap_s }`
- `GET /audio/<id>.wav` — serve a cached take (only when its receipt passed)

## Tests

Run the stubbed unit test suite from the repository root (no model weights or GPU required):

```bash
python -m unittest discover -s voice/tests -t voice/tests
```
