# Federated LoRA Round 1 — research record

## Included in this repository

- `federated_report.json`: recorded baseline and post-aggregation evaluation, client metrics, aggregation details, and adapter-preservation checks.
- `client_metrics.json`: per-client losses, optimizer steps, parameter deltas, and training times.
- `baseline_metrics.json`: baseline evaluation output from the original executed notebook.
- `client_1.jsonl`, `client_2.jsonl`, `client_3.jsonl`: four source-derived training examples per logical client, reconstructed from executed cell 74 of the original notebook.
- `evaluation.jsonl`: three source-derived held-out examples from that same cell.
- `manifest.json`: provenance, checksums, and limitations.

The 153,057,597-byte original archive contains the binary client LoRA states, global adapter, and exported adapter. It is kept outside ordinary Git history because GitHub blocks regular Git files over 100 MB. The archive is supplied separately in the project handoff; its SHA-256 is in `manifest.json`.

## Recorded result

One round of sample-weighted FedAvg over LoRA parameters was run as a **single-GPU sequential simulation** of three logical clients. Each client had four generated examples; evaluation used three generated examples.

- Baseline mean token-weighted loss: 0.5951563569
- Post-aggregation mean token-weighted loss: 0.5011484531
- Reported relative loss reduction: 15.7954969%
- Aggregated tensors: 128
- Aggregated parameters: 8,388,608
- Redistribution checks: passed for all three logical clients
- Original inference adapter unchanged: true

## Scientific interpretation and limits

This is not a distributed multi-device or multi-organization federated deployment. The records are small generated examples, not a representative benchmark. The metric is teacher-forced token-weighted language-model loss, not RTL compilation, functional correctness, or simulation pass rate. Do not describe the 15.8% loss reduction as a 15.8% improvement in RTL correctness.

## Missing binaries

The original notebook output records creation of `/kaggle/working/semicon_baseline_20261129_143142.zip`, with a 16.02 MB adapter and the SHA-256 recorded in `manifest.json`. That ZIP was not among the uploaded files inspected for this handoff and is not included here. The original full training dataset and the 4.408 GB full checkpoint are also not included.
