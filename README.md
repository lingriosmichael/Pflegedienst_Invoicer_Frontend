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
npm start
```

## Stack

- Next.js (App Router) + TypeScript
- Tailwind CSS + shadcn/ui (Base UI primitives)
- TanStack Query for server state
- Recharts for charts
- JWT bearer auth against the FastAPI backend (see `src/lib/auth-context.tsx`)
