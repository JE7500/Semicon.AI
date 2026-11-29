# Kaggle model worker

The active inference worker is [Semicon_AI_Kaggle_Worker.ipynb](Semicon_AI_Kaggle_Worker.ipynb). The original training and federated-learning experiment is preserved in [Semicon_AI_Research_Record.ipynb](Semicon_AI_Research_Record.ipynb); it is a research record, not the notebook to rerun as a clean worker.

## Before running

1. Open the notebook in Kaggle.
2. Enable a GPU accelerator (the recorded setup used an NVIDIA Tesla T4).
3. Enable internet access.
4. Attach the Kaggle dataset `sparshpandit9/semicon-ai-adapter`. The notebook checks for `/kaggle/input/datasets/sparshpandit9/semicon-ai-adapter/adapter_config.json`.
5. Add a Kaggle Secret named `SEMICON_MODEL_API_TOKEN` and grant the notebook access to it.

## Run

Run the cells from top to bottom. The notebook loads the existing `codellama/CodeLlama-7b-hf` base model in 4-bit NF4 and attaches the existing LoRA adapter in inference mode. It does not train or modify the adapter.

The worker exposes:

- `GET /health` — public worker health check
- `POST /v1/generate` — Verilog generation; requires `Authorization: Bearer <SEMICON_MODEL_API_TOKEN>`

The local backend must use the same secret:

- `SEMICON_MODEL_ENDPOINT` — the private/authenticated tunnel base URL
- `SEMICON_MODEL_API_TOKEN` — the same value stored in Kaggle Secrets

Keep `SEMICON_API_TOKEN` separate; that token protects the local application API.

## Limitations

This is a recovery candidate, not a validated production deployment. Run the local smoke test before opening a tunnel. A successful model response or RTL extraction does not establish functional correctness; use the project's Icarus Verilog verification workflow. VHDL is not supported by this worker.
