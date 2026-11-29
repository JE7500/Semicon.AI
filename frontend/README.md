# Semicon.AI frontend

React and Vite interface for the Semicon.AI RTL generation and verification workflow.

## Requirements

- Node.js compatible with the versions in `package.json`
- The Semicon.AI FastAPI backend running on `http://127.0.0.1:8001`
- A root-level `.env` containing `SEMICON_API_TOKEN` for the Vite development proxy

## Run locally

From this directory:

```powershell
npm ci
npm run dev
```

Vite serves the frontend and proxies `/api/*` to the local FastAPI backend. The proxy reads `SEMICON_API_TOKEN` from the repository-root `.env` and adds the bearer header server-side. Do not add API tokens to `VITE_*` variables or frontend source.

## Build and lint

```powershell
npm run lint
npm run build
```

The current interface integrates Verilog generation and Icarus Verilog verification. VHDL support is not integrated.
