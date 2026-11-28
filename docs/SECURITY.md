# Security Policy

## 1. Security Overview & Standards
Security is paramount at VIDEYA. We strictly enforce secrets management, secure API communication, and database access controls.

## 2. Environment Variables & Secret Management
- **NEVER** commit real API keys, tokens, passwords, or private certificates to the repository.
- Keep all local configurations in `.env` files which are excluded via `.gitignore`.
- Reference `.env.example` for the required configuration variables.
- Production secrets must be configured via secure environment injection or vault management in CI/CD.

## 3. Database Security & Row Level Security (RLS)
- Supabase tables must have Row Level Security enabled.
- Anonymous client access must be restricted to explicitly defined RLS policies.
- Service role keys must only be used within secure backend contexts and never exposed to client applications.

## 4. Reporting Vulnerabilities
If you discover a security vulnerability within VIDEYA, please report it immediately to the security lead.
