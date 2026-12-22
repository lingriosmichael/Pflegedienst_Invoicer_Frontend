# Pflegedienst Jung - Frontend (Next.js + Tailwind + shadcn/ui)

Web-based management system for invoice processing and patient data.

## Setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Runs on http://localhost:3000. The frontend communicates with the FastAPI backend
configured via `NEXT_PUBLIC_API_URL` (defaults to `http://127.0.0.1:8000`).

## Build

```bash
npm run build
cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/
node .next/standalone/server.js
```

### Docker image

```bash
docker build --build-arg NEXT_PUBLIC_API_URL=/api -t pflegedienst-gui .
```

`NEXT_PUBLIC_API_URL` is compiled into the browser code, so changing it needs a
new image build. With `/api`, the reverse proxy must send `/api/*` to the
backend with the `/api` prefix removed (the backend routes have no prefix). The
container listens on port 3000. The compose setup and the deployment steps live
in the backend repository (`DEPLOYMENT.md`).

## Stack

- Next.js (App Router) + TypeScript
- Tailwind CSS + shadcn/ui (Base UI primitives)
- TanStack Query for server state
- Recharts for charts
- JWT bearer auth against the FastAPI backend (see `src/lib/auth-context.tsx`)
