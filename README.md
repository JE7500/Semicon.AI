# Semicon.AI

Semicon.AI is a research prototype for generating Verilog RTL from natural-language hardware specifications and checking designs with generated testbenches and Icarus Verilog simulation.

The repository contains a React frontend, a FastAPI backend, a Kaggle GPU inference notebook, and a Verilog verification engine.

> **Project status:** This is a working prototype, not a production-ready hosted service. RTL returned by a language model must be reviewed and verified. The model adapter is not distributed in this repository.

## What is included

- **RTL generation:** The backend forwards specifications to a separately hosted model worker. The worker loads CodeLlama 7B with the project's LoRA adapter.
- **Testbench generation:** A deterministic testbench generator is available for supported Verilog circuit families. Coverage is not universal.
- **Simulation:** The verification engine compiles Verilog with Icarus Verilog and runs the result with VVP.
- **Frontend:** A React/Vite interface for RTL generation, testbench generation, and verification.
- **Federated-learning report:** The UI displays a saved experiment report. It is evidence of a one-round, single-GPU sequential simulation with three logical clients and synthetic records; it is not live multi-device federated training and does not establish privacy guarantees.

## Architecture

```text
React / Vite frontend
        |
        | /api (development proxy)
        v
FastAPI backend
   |                 |
   |                 +--> Testbench generator
   |                 |
   |                 +--> Icarus Verilog + VVP verification
   |
   +--> Authenticated HTTP request
            |
            v
      Kaggle GPU model worker
            |
            +--> CodeLlama 7B base model
            +--> LoRA adapter stored separately
```

## Requirements

- Python 3.10 or newer
- Node.js and npm versions supported by the Vite version in `frontend/package.json`
- Icarus Verilog, with both `iverilog` and `vvp` available on PATH
- A Kaggle GPU notebook runtime with internet access (for the supplied model-worker setup)
- Access to the base model and the existing LoRA adapter (for AI generation)

The frontend and local verification interface can be started without loading the model, but the AI generation endpoint requires a reachable model worker.

## Run locally (Windows PowerShell)

Run commands from the repository root unless stated otherwise.

### 1. Create the Python environment

```powershell
py -3.10 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r backend\requirements.txt
```

### 2. Configure environment variables

Create a private root-level `.env` file. The backend reads `.env` from its current working directory.

```powershell
Copy-Item backend\.env.example .env
notepad .env
```

Generate a new backend-to-frontend API token:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

Put the generated value in `SEMICON_API_TOKEN`. Do not use the example placeholder as a real token.

Configure the model-worker values when the Kaggle service is ready:

- `SEMICON_MODEL_ENDPOINT`: the base URL of the private model-worker tunnel, without `/v1/generate`
- `SEMICON_MODEL_API_TOKEN`: the same secret configured in the Kaggle worker
- `SEMICON_MODEL_TIMEOUT_SECONDS`: request timeout in seconds

Keep `SEMICON_API_TOKEN` and `SEMICON_MODEL_API_TOKEN` separate. The first protects the application API; the second authenticates the backend to the model worker.

### 3. Install and check Icarus Verilog

Install Icarus Verilog for your operating system and confirm both commands work:

```powershell
iverilog -V
vvp -V
```

If either command is not found, add the Icarus Verilog installation directory to PATH and restart the terminal.

### 4. Start the backend

From the repository root:

```powershell
python -m uvicorn backend.app.main:app --reload --host 127.0.0.1 --port 8001
```

The health endpoint is available at `http://127.0.0.1:8001/health`.

### 5. Start the frontend

Open a second terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`).

The Vite development proxy forwards `/api` requests to the backend and adds the backend API token on the server side. The token is not intended to be placed in React code or browser-visible `VITE_*` variables.

## Kaggle model worker setup

The active GPU inference worker is the Python notebook at [kaggle/Semicon_AI_Kaggle_Worker.ipynb](kaggle/Semicon_AI_Kaggle_Worker.ipynb). The original 84-cell Kaggle experiment and its recorded execution results are preserved separately as [kaggle/Semicon_AI_Research_Record.ipynb](kaggle/Semicon_AI_Research_Record.ipynb). Setup instructions are in [kaggle/README.md](kaggle/README.md).

The notebook loads the existing `codellama/CodeLlama-7b-hf` base model and the existing LoRA adapter attached as the Kaggle dataset `sparshpandit9/semicon-ai-adapter`. It does not retrain or replace the adapter.

In Kaggle, enable a GPU and internet access, attach the adapter dataset, and create a Kaggle Secret named `SEMICON_MODEL_API_TOKEN`. The worker reads the secret without printing it and requires it as a bearer token on `POST /v1/generate`.

Set the following in the private root-level backend `.env`:

- `SEMICON_MODEL_ENDPOINT`: the authenticated tunnel base URL from the Kaggle session
- `SEMICON_MODEL_API_TOKEN`: the same secret value stored in Kaggle Secrets
- `SEMICON_MODEL_TIMEOUT_SECONDS`: request timeout in seconds

The application API token `SEMICON_API_TOKEN` is separate and protects the local FastAPI endpoints. Never put either token in frontend JavaScript or commit it to Git.

The old `colab/` folder is retained as an optional scaffold; it is not the active model-worker path documented for this release.

## API endpoints

All `/v1/*` application endpoints require the bearer token configured as `SEMICON_API_TOKEN`. The Vite development proxy reads this value from the repository-root `.env` and forwards it server-side; it is not embedded in the browser bundle. Requests are rate-limited in-process (10 generation requests/minute and 30 other POST requests/minute per client IP). This simple limiter is intended for a single development process, not as a substitute for a production gateway.

Application endpoints require:

```http
Authorization: Bearer <SEMICON_API_TOKEN>
```

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Backend health and model configuration status |
| POST | `/v1/generate` | Generate RTL through the configured model worker |
| POST | `/v1/generate-testbench` | Generate a testbench for supported Verilog designs |
| POST | `/v1/verify` | Compile and simulate supplied Verilog RTL and testbench |
| POST | `/v1/generate-and-verify` | Generate RTL and run verification with a supplied testbench |

Example generation request:

```json
{
  "specification": "Design a 4-bit synchronous up counter with active-high synchronous reset and enable.",
  "hdl": "verilog",
  "module_name": "counter4",
  "constraints": [
    "Use input ports clk, reset and enable.",
    "Use output reg [3:0] count."
  ]
}
```

Send this JSON to `POST /v1/generate` with the bearer token. The model may still return incomplete or incorrect HDL; inspect the result and run verification before use.

## Language support

The Kaggle notebook runtime uses Python. Jupyter is the notebook format/interface, not the programming language. The application currently generates Verilog RTL only; VHDL generation and verification are not integrated. The verification engine uses Icarus Verilog and VVP.

## Research artifacts

The original Kaggle research record is preserved at [kaggle/Semicon_AI_Research_Record.ipynb](kaggle/Semicon_AI_Research_Record.ipynb). A source-derived record of the one-round federated LoRA experiment is organized under [research/federated_round_01/](research/federated_round_01/), including the per-client training records, held-out evaluation records, baseline and post-aggregation token-loss reports, provenance, and SHA-256 checksums.

The original 153 MB binary round archive contains the three client LoRA states, aggregated global adapter, exported adapter, and execution reports. It is intentionally kept outside ordinary Git history because GitHub blocks regular Git files over 100 MB. The archive is supplied separately with this project handoff; its SHA-256 is recorded in the research manifest. The baseline adapter backup ZIP is referenced in the notebook output but was not included in the uploaded source files, so it is not represented as an available binary artifact.

**Interpretation:** the experiment is a one-round, single-GPU sequential simulation of three logical clients, using 12 generated training examples and 3 generated evaluation examples. The reported 15.7955% reduction is in teacher-forced token-weighted language-model loss on those three examples; it is not a measured improvement in RTL functional correctness or generalization.

## HDL and verification scope

- The currently integrated verification engine uses Icarus Verilog and VVP.
- Automatic testbench generation supports selected circuit families; it is not a general-purpose testbench generator.
- The active Kaggle model worker accepts Verilog only. VHDL generation and simulation are not integrated.
- A successful compile proves syntax/elaboration for that run. A passing testbench only checks the cases written in that testbench; it does not prove correctness for every possible input or hardware condition.

## Federated-learning experiment

The Federated Learning page reads `frontend/src/federated_report.json`, a saved report from an experiment. The report describes one round, three logical clients, synthetic training records, and a sample-weighted parameter aggregation. The displayed loss is teacher-forced RTL completion loss, not functional RTL accuracy.

This report should not be described as live distributed training, a deployed federated adapter, a privacy guarantee, or proof of improved functional correctness.

## Security notes

- Never commit `.env`, API tokens, model credentials, or adapter weights.
- Keep the application API token and model-worker token separate.
- Use HTTPS and a private/authenticated tunnel for remote model-worker access.
- The verification endpoint executes submitted HDL through local compiler/simulator processes. Use it only with trusted input on a local development machine. Do not expose verification to untrusted public traffic until it runs inside a properly isolated sandbox with resource limits.
- Set `SEMICON_ENVIRONMENT=production` for a production backend. The current local verification endpoint then refuses to execute submitted HDL; do not re-enable public HDL execution without a separate isolated worker/container with CPU, memory, process and wall-clock limits.
- The built-in rate limiter is in-memory and per-process. Use a reverse proxy/API gateway with shared rate limits for multi-worker or public deployment.
- Configure HTTPS, secret management, request-size limits, monitoring and an isolated verification environment before accepting external users.

## Repository layout

```text
backend/
  app/
    config.py          Environment configuration
    main.py            FastAPI application and API routes
  requirements.txt
colab/
  README.md             GPU worker setup
  serve_model.py        Kaggle inference service
  requirements.txt
frontend/
  src/
    App.jsx
    App.css
    federated_report.json
  package.json
verification/
  engine.py              Icarus Verilog/VVP execution
  rtl/                   Example RTL designs
  testbench/             Example testbenches
```

## Contributing and reporting issues

When reporting a failure, include the circuit specification, HDL language, generated RTL, testbench, compiler output, simulator output, and the relevant environment details. Remove tokens, private URLs, and personal information before sharing logs.

---

Semicon.AI is intended as an engineering research prototype. Review generated hardware descriptions and verify them against the intended specification before synthesis or deployment.
