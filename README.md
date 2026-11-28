# VIDEYA

VIDEYA is an enterprise-grade e-commerce platform built for scale, performance, and seamless user experience.

---

## Tech Stack Overview

- **Frontend Applications**: [React](https://react.dev/) + [Vite](https://vite.dev/) (Customer Storefront & Admin Portal)
- **Backend Core**: [Node.js](https://nodejs.org/) & Express/Fastify modular micro-services architecture
- **Python Microservices**: [Python](https://www.python.org/) (FastAPI / processing engines for recommendations, analytics, and data jobs)
- **Database & Authentication**: [Supabase](https://supabase.com/) (PostgreSQL, Row Level Security, Realtime, Storage)
- **Third-Party Integrations**:
  - **Cashfree**: Secure payment processing & checkout gateway
  - **Shiprocket**: Logistics, order shipping & courier fulfillment
  - **Cloudinary**: Digital asset management, image optimization, and CDN delivery
  - **Notifications**: Transactional email, SMS, and WhatsApp alerts

---

## Repository Structure

```
VIDEYA/
├── .github/workflows/       # GitHub Actions CI/CD workflows
├── apps/
│   ├── customer/            # Customer-facing storefront (React + Vite)
│   └── admin/               # Internal administration dashboard (React + Vite)
├── backend/
│   ├── src/
│   │   ├── config/          # Environment & service configurations
│   │   ├── middleware/      # Auth, logging, error-handling middleware
│   │   ├── modules/         # Domain-driven feature modules
│   │   ├── routes/          # API route definitions
│   │   ├── services/        # Business logic services
│   │   └── utils/           # Shared helper functions
│   └── tests/               # Backend unit and integration test suites
├── services/
│   └── python/
│       ├── app/             # Python FastAPI service application
│       └── tests/           # Python test suite
├── supabase/
│   ├── migrations/          # Version-controlled SQL migration scripts
│   ├── schemas/             # Declarative schema definitions
│   └── seed/                # Development database seed fixtures
├── integrations/
│   ├── cashfree/            # Cashfree payment API client & webhook handlers
│   ├── shiprocket/          # Shiprocket shipping API client
│   ├── cloudinary/          # Cloudinary media upload & transform client
│   └── notifications/       # Email/SMS/Push notifications service
└── docs/                    # Architecture, design docs, and API contracts
```

---

## Team Ownership Rules

| Team Member | Domain / Directories | Responsibilities | Integration Branch |
| :--- | :--- | :--- | :--- |
| **Vishal** | `apps/*` (`apps/customer`, `apps/admin`) | Customer storefront UI/UX, Admin dashboard, state management, client routing | `frontend` |
| **Dev** | `backend/*`, `services/python/*` | API endpoints, business logic, microservices, auth middleware, test suites | `backend` |
| **Sadar** | `supabase/*`, `integrations/*` | Database schemas, RLS policies, migrations, payment & courier integrations | `database` |

---

## Branching & Contribution Strategy

The VIDEYA repository follows a structured multi-tier branching workflow:
`feature/*` → `frontend` / `backend` / `database` → `testing` (Full Integration & QA) → `main` (Production-ready)

1. **`main`**: Protected production branch. All changes must arrive via reviewed pull requests from `testing` after integration testing passes.
2. **`testing`**: Shared pre-production integration and QA environment where `frontend` (Vishal), `backend` (Dev), and `database` (Sadar) branches are merged and tested together before creating a PR into `main`.
3. **Team Integration Branches**:
   - `frontend`: Vishal's integration branch for all client-side developments.
   - `backend`: Dev's integration branch for API and service layer developments.
   - `database`: Sadar's integration branch for database schemas and integration modules.
4. **Feature Branches**:
   - Name format: `feature/<team-or-scope>/<short-description>` (e.g., `feature/auth-middleware`, `feature/cart-ui`).
   - Branch off the respective integration branch and open PRs back into it.

---

## Security Guidelines

- **NEVER** commit real API keys, credentials, or `.env` files to Git.
- Always use `.env.example` as a template for required environment variables.
- Review `.gitignore` before committing files.
