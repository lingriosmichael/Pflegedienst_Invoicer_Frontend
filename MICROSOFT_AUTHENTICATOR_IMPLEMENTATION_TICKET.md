# Implementation ticket: Microsoft Entra ID (Free) + Authenticator MFA for the Mitarbeiter Portal

**Status:** Postponed until further notice (2026-09-23) — approved scope, no engineering scheduled  
**Depends on:** [`MICROSOFT_AUTHENTICATOR_PROPOSAL.md`](./MICROSOFT_AUTHENTICATOR_PROPOSAL.md) (revised recommendation: Entra ID Free tier + Security Defaults, 3 named accounts)  
**Estimate:** 5–8 engineering days  
**Scope:** `pflegedienst_invoicer` (backend) and `pflegedienst_gui` (frontend)

No Microsoft Entra tenant exists yet as of this ticket's creation. Section 1 below covers creating one; it can be done independently of, and ahead of, resuming engineering work.

## Current state (verified in code, 2026-09-23)

- Single hardcoded admin identity via `ADMIN_USERNAME` / `ADMIN_PASSWORD_HASH` env vars — `pflegedienst_invoicer/app/core/auth.py`. No user/employee/role collection exists anywhere in MongoDB (`app/db/mongodb_schema.py` only defines patient/billing/import collections).
- `POST /auth/login` (`app/routers/auth.py`) checks the single bcrypt hash and issues a JWT with only `sub`/`iat`/`exp` claims (`auth.py:48-55`), 7-day expiry by default.
- A single global ASGI middleware, `require_auth` (`backend.py:36-51`), requires a valid bearer JWT on every route except `/health` and `/auth/login`. There is no per-route role check — any valid token has full access.
- Frontend stores the raw JWT in `localStorage` (`pflegedienst_gui/src/lib/auth.ts`) and attaches it via the `apiFetch` wrapper (`pflegedienst_gui/src/lib/api.ts:9-19`).
- CORS allowlist is a static list mixing dev and prod origins (`backend.py:57-71`), `allow_credentials=True` with wildcard methods/headers.

This means the migration is a from-scratch addition (new user model, new login flow, new middleware), not an extension of partial work — there is nothing to reuse from the current single-admin path except the general shape of `require_auth`.

## Target end state

- 3 named employees sign in with **Mit Microsoft anmelden**, authenticate via their own Microsoft account, and are required by tenant **Security Defaults** to use Microsoft Authenticator.
- The API validates a Microsoft-issued token (signature, tenant, audience, expiry) instead of checking a password.
- A minimal local collection maps each employee's immutable Entra object ID to a role (`staff` or `admin`) and an active/inactive flag.
- The legacy `ADMIN_USERNAME`/`ADMIN_PASSWORD_HASH` login path is removed once the 3 accounts are migrated and accepted.
- No production access token is stored in `localStorage`.

## Work items

### 0. Create the Microsoft Entra tenant (no tenant exists yet — can be done now, independently of the postponed engineering work)

This is free and takes about 10 minutes. No credit card is required for Entra ID Free.

- [ ] Go to https://entra.microsoft.com (or https://portal.azure.com) and choose "Create one!" / "No account? Create one" to create a **new organization tenant** — not a personal Microsoft account. Provide an organization name (e.g. "Pflegedienst Jung"), country/region, and an initial `<name>.onmicrosoft.com` domain (free, always available).
- [ ] The sign-up account automatically becomes the tenant's first **Global Administrator**. Set a strong password and register MFA on it immediately — this is the most sensitive account in the system (break-glass account).
- [ ] Create a **second** Global Administrator account for a second trusted person, so a single lost/locked account can't strand the tenant.
- [ ] *(Optional, can be done later)* Add the real production domain under Entra → **Custom domain names**, verified via a DNS TXT record, so employees sign in as `name@<real-domain>` instead of `name@<name>.onmicrosoft.com`.
- [ ] Create the 3 named employee accounts: Entra admin center → **Users** → **New user** → **Create new user** (one each, temporary password, changed on first sign-in).
- [ ] Enable **Security Defaults**: Entra admin center → **Identity** → **Properties** → **Manage Security Defaults** → **Enabled**. This single free toggle is what forces all 3 accounts to register and use Microsoft Authenticator MFA — it is the entire "extra security layer" this project delivers, with no license cost.

Once this section is done, the tenant itself is fully ready; everything below (app registration, roles, and all code changes) is engineering work and stays postponed until resumed.

### 1. Entra application setup (owner + whoever holds tenant admin)
- [ ] Register an application ("Pflegedienst Mitarbeiter Portal") with redirect URIs for dev (`http://localhost:3000/auth/callback`) and prod (`https://<prod-domain>/auth/callback`).
- [ ] Register the API (App ID URI / scope, e.g. `api://pflegedienst-api/access_as_user`).
- [ ] Define two app roles: `staff`, `admin`. Assign the 3 employees to the correct role in Enterprise Applications → Users and groups.
- [ ] Record: tenant ID, client ID (frontend app), API app ID URI, and the 3 employees' Entra object IDs — needed for step 3.

### 2. Backend changes (`pflegedienst_invoicer`)
- [ ] Add `employee_access_profiles` MongoDB collection:
  ```text
  employee_access_profiles
    entra_tenant_id
    entra_object_id      # unique, immutable identity key — never email
    display_name
    role                 # "staff" | "admin"
    active
    created_at
    updated_at
    created_by
    deactivated_at
    deactivated_by
  ```
  Seed the 3 known accounts via a one-off script (mirrors the existing `scripts/set_admin_password.py` pattern), not a UI, since there are only 3.
- [ ] Add token validation against Microsoft's published JWKS (tenant-pinned issuer, audience = API app ID URI, algorithm allowlist, required claims `tid`/`oid`/`exp`). Reject wrong-tenant, wrong-audience, expired, or unsigned tokens.
- [ ] Replace `require_auth` in `backend.py` to validate the Microsoft token instead of the local JWT, then look up `entra_object_id` in `employee_access_profiles`; reject if missing or `active: false`. Set `request.state.actor` to `{object_id, role}`.
- [ ] Add role checks on top of the existing "any valid token = full access" model — at minimum, restrict any account-management/admin-only actions to `role == "admin"`.
- [ ] Remove `POST /auth/login`'s password path once cutover is complete; keep `/health` public.
- [ ] Add audit log entries (object_id, action, timestamp — no token contents, no patient data) for login, role-denied, and deactivation events.
- [ ] Rate-limit `/auth/*` endpoints that remain public during the OIDC handshake (e.g. token exchange callback if the backend brokers it).
- [ ] Update `.env.sample` with the new required vars (tenant ID, client ID, API audience) and remove `ADMIN_USERNAME`/`ADMIN_PASSWORD_HASH` once migration is accepted.

### 3. Frontend changes (`pflegedienst_gui`)
- [ ] Replace the username/password form with a **Mit Microsoft anmelden** button using MSAL.js (`@azure/msal-browser` + `@azure/msal-react`), authorization-code flow with PKCE.
- [ ] Add `/auth/callback` route handling the redirect back from Microsoft.
- [ ] Add denied-access, expired-session, and logout UI states with German copy.
- [ ] Preserve the originally requested path and redirect there after successful login.
- [ ] Stop storing the production bearer token in `localStorage` (`pflegedienst_gui/src/lib/auth.ts`); use MSAL's own token cache (sessionStorage) or a short-lived server-set `Secure`/`HttpOnly`/`SameSite` cookie if the backend brokers the session.
- [ ] Update `apiFetch` (`pflegedienst_gui/src/lib/api.ts`) to attach the Microsoft access token (or session cookie) instead of the legacy JWT.

### 4. Tests
- [ ] Backend: reject expired token, wrong tenant, wrong audience, unassigned object ID, deactivated account; accept valid `staff` and `admin` tokens with correct role scoping.
- [ ] Frontend: login redirect, callback handling, denied-access screen, logout, session-expiry redirect.
- [ ] Manual test matrix: 3 real accounts sign in successfully with Authenticator; a 4th/unassigned Microsoft account is rejected; a deactivated profile is rejected immediately.

### 5. Rollout
- [ ] Deploy to staging with synthetic data; validate end-to-end with one non-admin test account.
- [ ] Migrate the 3 real employees; keep the legacy admin login disabled-but-present for one rollback window.
- [ ] Remove the legacy `ADMIN_USERNAME`/`ADMIN_PASSWORD_HASH` path after acceptance.
- [ ] Update `TECHNICAL_HANDOVER.md` with the new auth architecture, the `employee_access_profiles` schema, and the onboarding/offboarding runbook for the 3 accounts.

## Acceptance criteria

- [ ] All 3 named employees have individual Entra identities; no shared credential exists.
- [ ] Password-only authentication cannot produce an application session.
- [ ] Microsoft Authenticator MFA is enforced tenant-wide by Security Defaults.
- [ ] Users outside the tenant, or tenant users not in `employee_access_profiles`, are rejected.
- [ ] A deactivated `employee_access_profiles` row immediately loses API access.
- [ ] `staff`/`admin` role checks are enforced server-side, not only hidden in the UI.
- [ ] No production access token is persisted in `localStorage`.
- [ ] Protected endpoints return 401/403 correctly; logout and session expiry behave predictably.
- [ ] Backend and frontend automated tests pass; frontend typecheck/lint/build pass.
- [ ] The legacy shared admin login is removed or explicitly disabled.
- [ ] `TECHNICAL_HANDOVER.md` reflects the new architecture.

## Explicitly out of scope for this ticket

- Entra ID P1/P2 Conditional Access (can be added later for ~€18.30/month total across the 3 accounts if the owner wants device/location restrictions).
- Self-service onboarding UI for adding new employees beyond the 3 (manual script is sufficient at this scale).
- Intune device management, Microsoft Graph sync, multi-tenant support.
