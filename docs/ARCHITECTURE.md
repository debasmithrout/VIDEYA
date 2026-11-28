# Architecture & System Design

This document outlines the architecture, directory structure, module ownership, and Git workflow rules for the VIDEYA platform.

---

## 1. Directory & Module Ownership

| Owner | Directory Scope | Subsystems & Responsibilities |
| :--- | :--- | :--- |
| **Vishal** | `apps/*` | Customer storefront (`apps/customer`), Admin dashboard (`apps/admin`), client build configurations, state management, and component libraries. |
| **Dev** | `backend/*`, `services/python/*` | Core Node.js API server (`backend/src/*`), endpoints, routes, business logic, middleware, tests, and Python microservice engine (`services/python/*`). |
| **Sadar** | `supabase/*`, `integrations/*` | Supabase schema design, migrations, RLS security policies, seed fixtures, and third-party SDK integrations (Cashfree, Shiprocket, Cloudinary, Notifications). |

---

## 2. Git Branching Strategy

The repository maintains long-lived integration branches corresponding to team domains, which merge into a shared `testing` integration and QA environment before promoting to `main`:

```
[main] (Production releases)
   ▲
   └── [testing] (Shared Pre-Production Integration & QA)
          ▲
          ├── [frontend] (Vishal)
          │      └── feature/frontend/*
          ├── [backend] (Dev)
          │      └── feature/backend/*
          └── [database] (Sadar)
                 └── feature/database/*
```

### Branching Workflow:
`feature/*` → `frontend` / `backend` / `database` → `testing` (Full Integration & QA) → `main` (Production-ready)

### Core Branch Roles:
- **`main`**: Production-ready, stable releases. Protected branch. Merges into `main` occur strictly via reviewed PRs from `testing` after full integration testing passes.
- **`testing`**: Shared pre-production integration and QA environment where `frontend` (Vishal), `backend` (Dev), and `database` (Sadar) branches are merged and tested together before creating a PR into `main`.
- **`frontend`**: Active integration branch for frontend features managed by Vishal.
- **`backend`**: Active integration branch for backend & Python services managed by Dev.
- **`database`**: Active integration branch for database schemas and integration modules managed by Sadar.
- **`feature/*`**: Short-lived feature branches cut from their respective domain branch (e.g., `feature/checkout-flow` from `frontend`). Merged back into their respective domain branch via PR.

---

## 3. Technology Stack Breakdown

- **Client Layer**: React 18+, Vite, Tailwind CSS / UI Library, React Router / TanStack Query
- **API & Services Layer**: Node.js (TypeScript/JavaScript), Express / Fastify, Python 3.11+
- **Data Layer**: Supabase PostgreSQL with Row Level Security (RLS) enabled on all public tables
- **Storage & Media**: Cloudinary for image optimization, responsive formats, and CDN caching
- **Payment Processing**: Cashfree Payment Gateway with webhook validation and reconciliation
- **Fulfillment**: Shiprocket API integration for label generation and tracking
