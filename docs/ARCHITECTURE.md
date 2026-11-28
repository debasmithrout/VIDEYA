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

The repository maintains long-lived integration branches corresponding to team domains:

```
[main] (Production releases)
   ▲
   ├── [frontend] (Vishal)
   │      └── feature/frontend/*
   ├── [backend] (Dev)
   │      └── feature/backend/*
   └── [database] (Sadar)
          └── feature/database/*
```

### Core Branch Roles:
- **`main`**: Production-ready, stable releases. Merges into `main` occur via PRs after integration testing.
- **`frontend`**: Active integration branch for frontend features managed by Vishal.
- **`backend`**: Active integration branch for backend & Python services managed by Dev.
- **`database`**: Active integration branch for database schemas and integration modules managed by Sadar.
- **`feature/*`**: Short-lived feature branches cut from their respective domain branch (e.g., `feature/checkout-flow` from `frontend`).

---

## 3. Technology Stack Breakdown

- **Client Layer**: React 18+, Vite, Tailwind CSS / UI Library, React Router / TanStack Query
- **API & Services Layer**: Node.js (TypeScript/JavaScript), Express / Fastify, Python 3.11+
- **Data Layer**: Supabase PostgreSQL with Row Level Security (RLS) enabled on all public tables
- **Storage & Media**: Cloudinary for image optimization, responsive formats, and CDN caching
- **Payment Processing**: Cashfree Payment Gateway with webhook validation and reconciliation
- **Fulfillment**: Shiprocket API integration for label generation and tracking
