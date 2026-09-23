# Microsoft Authenticator for the Mitarbeiter Portal

**Status:** Proposal only — no implementation has been approved or performed  
**Prepared:** 23 September 2026 (revised same day after owner feedback)  
**Applies to:** `pflegedienst_gui` frontend and the sibling `pflegedienst_invoicer` API  
**Decision owner:** Pflegedienst Jung

**Revision note:** the original draft priced Entra ID P1 (€6.10/user/month) for all 15 employees and assumed a full multi-role employee lifecycle. Owner feedback: (1) no recurring paid license, (2) an actual extra security layer given the sensitivity of patient data, (3) only **3 of the 15 employees** will ever get portal accounts. Both points are addressed below without changing the recommended identity provider.

## 1. Executive summary

Adding Microsoft Authenticator is a **medium-sized authentication project**, not just a new six-digit input field. The existing API issues a seven-day JWT immediately after one shared administrator username/password is accepted (confirmed in code: `pflegedienst_invoicer/app/core/auth.py` is a single hardcoded admin identity from two env vars, with **no user/employee collection anywhere** in MongoDB). The frontend stores that JWT in browser `localStorage` (`pflegedienst_gui/src/lib/auth.ts`). There are currently no individual employee accounts, roles, device enrollment records, recovery workflow, or session revocation controls.

There are two technically different ways to say "use Microsoft Authenticator":

1. **Self-hosted TOTP:** our website displays a QR code once; Microsoft Authenticator then generates a six-digit code every 30 seconds. We build and operate employee accounts, QR enrollment, verification, recovery, secret storage, and account administration ourselves.
2. **Microsoft Entra ID:** Microsoft owns the employee sign-in and Authenticator enrollment experience. Our application redirects the employee to Microsoft, then accepts only a correctly signed Microsoft identity token. We retain only application access and role information.

### Recommendation (revised)

Use **Microsoft Entra ID, Free tier, with "Security Defaults" enabled** — not the paid P1 tier originally proposed. Security Defaults is Microsoft's no-cost baseline policy and it already **requires all users to register and use Microsoft Authenticator MFA**; that is the entire "extra security layer" being asked for, at €0/month. Entra ID P1's paid Conditional Access rules (device compliance, location/IP restrictions, sign-in risk scoring) are not needed for a 3-person admin group and can be added later with zero rearchitecting if the business ever wants them.

Because only **3 named employees** (of 15) receive portal access, this is a small, fixed identity set — not an evolving 15-person employee directory. That shrinks both viable options considerably from the original estimate:

- **Entra ID Free (recommended):** ~**5–8 engineering days**. Microsoft still owns password reset, Authenticator enrollment, and signing-key rotation; the app only validates tokens and maps 3 known Entra object IDs to local roles.
- **Self-hosted TOTP (Option A):** ~**7–10 engineering days**. Viable at this scale — 3 hardcoded accounts is a much smaller lift than the 15-person lifecycle originally scoped — and keeps 100% of the login path inside our own infrastructure with no third-party identity dependency. The trade-off is that *we* own secret storage, recovery, and lockout handling instead of Microsoft.

Recommendation stands: **Entra ID Free + Security Defaults**. It gives Microsoft-managed, phishing-resistant MFA and removes password/QR-secret custody from our application, for no recurring cost, at a scope matched to 3 real users. Option A remains documented below as the fallback if the owner decides Microsoft should have no role at all in employee login.

The public landing page remains public. Only the Mitarbeiter portal and every patient/billing API endpoint are protected.

## 2. What the employee experiences

### First-time setup

With the recommended Entra approach:

1. An administrator creates or invites the employee in the organization’s Microsoft Entra tenant.
2. The administrator assigns the employee access to the Pflegedienst application and an application role.
3. The employee opens the Mitarbeiter portal and selects **Mit Microsoft anmelden**.
4. Microsoft asks the employee to register Microsoft Authenticator if it is not already registered.
5. Microsoft displays the QR code and verifies the phone. The Pflegedienst website does **not** generate, receive, or store the QR-code secret.
6. Microsoft redirects the employee back to the portal after successful authentication.

### Normal sign-in

1. The employee selects **Mit Microsoft anmelden**.
2. Microsoft checks the employee’s account and required authentication method.
3. The employee approves the request in Microsoft Authenticator or uses the configured Microsoft authentication method.
4. Microsoft returns a short-lived, signed identity/access token.
5. The application verifies the tenant, token signature, issuer, audience, expiry, employee identity, assigned role, and active application access before showing any protected information.

The QR code is therefore normally a **one-time enrollment step**, not something scanned at every login.

## 3. Current state and why the ticket is not tiny

Current authentication is intentionally simple:

- one administrator identity from `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH`;
- `POST /auth/login` immediately returns a signed JWT after the password check;
- every valid token has access to every protected API endpoint;
- the JWT lasts seven days by default;
- the frontend stores it in `localStorage`;
- there is no user collection, role model, offboarding workflow, recovery process, session revocation, or MFA audit trail.

Adding only a QR page or six-digit form would leave the security boundary unchanged. The API must reject every request until Microsoft authentication and local authorization have both succeeded.

## 4. Options

### Option A — self-hosted six-digit TOTP

Microsoft Authenticator acts only as a standards-based code generator. It does not need to know the application or call Microsoft during each login.

#### What we would build

- a MongoDB employee/user collection;
- unique employee accounts and password hashes;
- one-time QR enrollment;
- encrypted TOTP secrets;
- six-digit verification challenges;
- single-use recovery codes;
- lost-phone and MFA-reset workflows;
- account activation/deactivation;
- roles and endpoint authorization;
- secure sessions, throttling, lockout, and audit events;
- an administrator interface for employee access management.

#### Cost

- Microsoft Authenticator mobile app: no charge to the employee.
- Microsoft service/license charge for standards-based TOTP: none.
- Hosting: no separate MFA service is required.
- Main cost: design, development, testing, security review, and continued responsibility for identity recovery and secret protection.

#### Estimated ticket size

**7–10 engineering days** for a production-hardened implementation covering the 3 named accounts that will actually exist. This is smaller than a general 15-person employee-lifecycle build (no self-service onboarding UI, no bulk directory sync needed for a fixed 3-person set) but still requires QR enrollment, encrypted secret storage, recovery codes, and lockout handling from scratch.

#### Advantages

- no per-user Microsoft license;
- works offline after enrollment;
- compatible with Microsoft Authenticator and other TOTP applications;
- full control over the interface.

#### Disadvantages

- we become responsible for passwords, QR secrets, account recovery, lost phones, employee offboarding, and administrator resets;
- six-digit TOTP codes are not phishing-resistant;
- a compromised application database can expose encrypted MFA seeds if application encryption keys are also compromised;
- more custom security-sensitive code and more ongoing maintenance.

### Option B — Microsoft Entra ID with Microsoft Authenticator

Microsoft acts as the identity provider. Employees use organization-managed Microsoft identities. The application uses OpenID Connect/OAuth 2.0 and validates Microsoft-issued tokens.

#### What we would build

- Entra application registrations for the portal and protected API;
- Microsoft sign-in/callback/logout handling;
- backend validation of Microsoft access tokens;
- a small local access profile keyed by the immutable Entra user ID;
- application roles such as `staff` and `admin`;
- route and endpoint authorization;
- audit events for application access and administrative changes;
- migration away from the shared admin login and browser `localStorage` JWT;
- documented onboarding, offboarding, recovery, and emergency-access procedures.

Microsoft handles:

- passwords and password reset;
- Authenticator QR enrollment;
- registered authentication methods;
- Microsoft identity tokens and signing-key rotation;
- tenant sign-in logs;
- account disabling;
- Conditional Access policies when licensed.

#### Cost (revised — no paid tier required)

The Microsoft Authenticator app itself is free. Microsoft currently documents three Entra ID tiers:

| Plan | Published price | Relevance |
|---|---:|---|
| **Entra ID Free** | **€0** | Security Defaults: tenant-wide mandatory MFA (Authenticator), basic sign-in protection. **Sufficient for this recommendation.** |
| Entra ID P1 | €6.10/user/month, annual billing, plus VAT | Custom Conditional Access (device/location/risk rules) — not needed for a 3-account admin group |
| Entra ID P2 | €8.70/user/month, annual billing, plus VAT | Risk-based identity protection, privileged identity management — not needed at this scale |

**Recommendation: Entra ID Free with Security Defaults turned on.** Security Defaults is a single tenant-wide toggle (no per-user license needed) that already:

- requires every user to register a strong authentication method (Microsoft Authenticator);
- requires MFA for all users, always, with no exceptions;
- blocks legacy/basic authentication protocols;
- requires admins to use MFA for every sign-in.

That satisfies "a real extra security layer" at **€0/month recurring**, for 3 accounts or 300. P1/P2 only become relevant later if the owner wants finer-grained rules (e.g., "only allow sign-in from Germany" or "require a compliant/managed device") — that is an incremental upgrade, not a redesign, and should not block this project. Existing Microsoft 365 subscriptions should still be checked in case P1 is already included at no extra cost, but it is not a requirement to proceed.

#### Estimated ticket size

**5–8 engineering days**, assuming a Microsoft 365/Entra tenant exists or can be created (organizations of this size that use Outlook/Word/Teams almost always already have one) and a Microsoft administrator is available to enable Security Defaults and create 3 user accounts. The estimate includes application changes, tests, deployment configuration, and an operating runbook, scoped to exactly 3 named accounts rather than a general employee directory. Tenant procurement, organizational approval, independent penetration testing, and device rollout are outside that range.

#### Advantages

- less custom authentication and recovery code;
- individual employee identity and centralized offboarding;
- Microsoft-managed MFA enrollment and signing keys;
- Conditional Access can require MFA, selected authentication strengths, locations, or compliant devices;
- easier future adoption of passkeys or security keys;
- stronger sign-in and audit administration.

#### Disadvantages

- tenant setup and administration are required;
- P1 licensing is recommended for granular policy control;
- sign-in depends on Microsoft identity services;
- an incorrect tenant or Security Defaults configuration can lock out employees, so a tested emergency-access procedure is required (mitigated here by the small, 3-account scope — an emergency admin path is easy to test exhaustively).

## 5. Recommended implementation architecture

```mermaid
sequenceDiagram
    participant E as Employee browser
    participant W as Mitarbeiter portal
    participant M as Microsoft Entra ID
    participant A as Pflegedienst API
    participant D as MongoDB

    E->>W: Open Mitarbeiter portal
    W->>M: Authorization request
    M->>E: Account + Authenticator verification
    M->>W: Authorization response
    W->>A: Request with protected identity/session
    A->>M: Validate issuer/signing metadata as required
    A->>A: Validate signature, tenant, audience, expiry and role
    A->>D: Load local access profile and organization scope
    A-->>W: Authorized response
```

Recommended boundaries:

- `www.<domain>`: public landing page;
- `mitarbeiter.<domain>` or `/login`: authenticated staff portal;
- `api.<domain>`: API, with no patient or billing endpoint accessible anonymously;
- only Microsoft Entra tenant users explicitly assigned to the application may sign in;
- a successful Microsoft login proves identity, while the API’s local role checks decide what that employee may do.

For the browser session, use a short-lived server-managed session in a `Secure`, `HttpOnly`, `SameSite` cookie where practical. Do not continue storing the production bearer token in `localStorage`.

## 6. Requirements before implementation

### 6.1 Business decisions

The owner must provide or approve:

- final list of the **3 named employees** who receive portal access (of the 15 total staff);
- whether an Entra/Microsoft 365 tenant already exists;
- current Microsoft 365 license names for those 3 employees (Free tier requires no specific license, but confirm none of them are missing a Microsoft 365 identity entirely);
- one unique organization account per one of the 3 employees;
- application roles and what each role may view/change;
- who may add, disable, or change employee access;
- whether personal phones may be used for Authenticator;
- lost/replaced-phone and employment-termination procedures;
- session duration and inactivity timeout;
- final production domains and hosting provider;
- one named emergency-access owner and a securely stored break-glass procedure.

Shared employee accounts must not be used.

### 6.2 Microsoft tenant requirements

- Microsoft Entra tenant under organization control (Free tier — no per-user license purchase required);
- at least two carefully protected tenant administrators to avoid a single-person dependency;
- verified organization domain if desired for employee sign-in names;
- the 3 named employee identities created (or confirmed to already exist) in the tenant;
- **Security Defaults enabled** at the tenant level (this is the entire paid-tier substitute — one setting, no license cost);
- application registrations for the portal and API;
- exact development and production redirect/logout URLs;
- API identifier, scopes, and application roles;
- test employee account not holding a tenant administrator role;
- emergency account excluded only where Microsoft's break-glass guidance requires it;
- sign-in and audit-log review responsibility.

If the owner later wants Conditional Access rules beyond Security Defaults (e.g., restrict sign-in by country, require a managed device), that requires upgrading the 3 accounts to Entra ID P1 (~€18.30/month total for 3 users) — a small, optional, reversible add-on to this design, not a prerequisite.

### 6.3 Application requirements

Frontend:

- replace username/password submission with Microsoft sign-in;
- add callback, loading, denied-access, expired-session, and logout states;
- preserve the intended return path after authentication;
- do not expose tokens, tenant details, or authentication errors unnecessarily;
- provide accessible keyboard/focus behavior and German user-facing messages.

Backend:

- remove immediate JWT issuance from the current password-only flow;
- validate Microsoft token signature against published signing keys;
- pin the accepted tenant ID, issuer, client/API audience, algorithms, and required claims;
- reject expired, wrong-tenant, wrong-audience, unsigned, or incorrectly assigned identities;
- authorize every protected endpoint by local role and `org_id` scope;
- use the Entra immutable object identifier as the external identity key, not a mutable email address;
- record security-relevant access events without patient data or token contents;
- rate-limit public authentication-related endpoints;
- provide safe account deactivation and session-expiry behavior.

Local database access profile, proposed minimum fields:

```text
employee_access_profiles
  org_id
  entra_tenant_id
  entra_object_id
  display_name
  role
  active
  created_at
  updated_at
  created_by
  deactivated_at
  deactivated_by
```

No Microsoft password, Authenticator QR secret, or rolling six-digit code should be stored in this collection.

### 6.4 Production infrastructure requirements

- HTTPS only, with HTTP redirected to HTTPS;
- API and database not exposed directly beyond what the deployment requires;
- production CORS allow-list containing only the real portal origin;
- MongoDB and administrative tools not publicly reachable;
- secrets stored in the hosting platform’s secret manager, not source control;
- secure headers and a restrictive Content Security Policy;
- encrypted backups for MongoDB and patient/invoice files;
- tested restore process;
- centralized security and availability logging without patient document contents;
- dependency/security update process;
- staging environment with synthetic data only;
- independent pre-production security review or penetration test.

MFA protects account login. It does not replace endpoint authorization, encryption, backup controls, patching, monitoring, data minimization, or incident response.

## 7. Work breakdown and estimate

The following estimate is for the recommended Entra approach.

| Work package | Estimate |
|---|---:|
| Confirm the 3 named accounts, roles, session policy, domains and tenant readiness | 0.5 day |
| Enable Security Defaults, register the app in Entra, configure API scopes/roles | 0.5–1 day |
| Replace frontend login/session flow and implement error/logout states | 1–1.5 days |
| Replace backend shared-admin JWT validation with Entra token validation | 1–1.5 days |
| Add local employee access profiles (3 rows) and role authorization | 0.5–1 day |
| Add audit events, deactivation behavior and operational safeguards | 0.5–1 day |
| Automated backend/frontend tests and authentication abuse cases | 1–1.5 days |
| Staging rollout, documentation, administrator handover and production checklist | 0.5–1 day |
| **Total** | **5–8 engineering days** |

Estimate assumptions:

- one organization/tenant;
- exactly **3 named employee accounts** at launch, not the full 15-person staff;
- two initial roles (`staff`, `admin`);
- no patient-facing accounts;
- no complex Microsoft Graph synchronization;
- no Intune device-compliance rollout in the first ticket;
- no redesign of unrelated application pages;
- a tenant administrator is available when configuration decisions are needed.

Factors that increase the ticket:

- no existing Microsoft tenant or unclear tenant ownership;
- many custom roles or per-screen/per-patient permissions;
- multiple organizations/tenants;
- required device management through Intune;
- migrating employees without known unique identities;
- a hosting redesign or reverse-proxy/BFF migration;
- formal certification, external audit, or regulatory documentation.

## 8. Proposed delivery phases

### Phase 0 — approval and tenant check

- choose Entra ID or self-hosted TOTP;
- inventory existing Microsoft licenses;
- approve roles and employee lifecycle;
- confirm production domain and hosting architecture.

### Phase 1 — staging identity integration

- configure Entra test registrations;
- implement frontend redirect/callback/logout;
- validate Microsoft access tokens in the API;
- add local access profiles and roles;
- run with synthetic data.

### Phase 2 — hardening

- replace `localStorage` JWT behavior;
- enforce short sessions and expiry;
- add access audit events and rate limiting;
- lock CORS and security headers to production origins;
- test wrong tenant, removed user, expired token, replay, role denial, and lost access.

### Phase 3 — controlled rollout

- create/assign employee identities;
- pilot with one non-administrator employee;
- enable policy in report-only/test mode first;
- test recovery and emergency access;
- migrate remaining employees;
- disable and remove the legacy shared-admin login after acceptance.

### Phase 4 — production acceptance

- complete a security review;
- verify logs, backups and restore procedure;
- confirm all patient/billing endpoints reject anonymous and unassigned users;
- document onboarding/offboarding and incident response;
- update the main technical handover to reflect the implemented architecture.

## 9. Acceptance criteria

The work is complete only when:

- every employee has an individual identity;
- password-only authentication cannot produce an application session;
- Microsoft Authenticator/MFA is required by the approved tenant policy;
- users from other Microsoft tenants are rejected;
- authenticated but unassigned users are rejected;
- disabled employees lose application access;
- `staff` and `admin` authorization rules are enforced by the API, not only hidden in the UI;
- no production access token is persisted in browser `localStorage`;
- protected endpoints consistently return 401 or 403 as appropriate;
- logout and session expiry work predictably;
- authentication and access changes have auditable records without sensitive payloads;
- recovery and emergency-access procedures have been tested;
- automated authentication and authorization tests pass;
- frontend typecheck, lint and production build pass;
- backend tests pass;
- production CORS, HTTPS, headers and secret configuration have been reviewed;
- the legacy shared administrator login is removed or explicitly disabled;
- `TECHNICAL_HANDOVER.md` is updated after implementation.

## 10. Decisions required for approval

Before engineering starts, approve or answer:

1. **Identity approach:** recommended Entra ID Free + Security Defaults, or self-hosted TOTP?
2. **Named users:** confirm the 3 specific employees who receive portal access.
3. **Tenant:** does a Microsoft 365/Entra tenant already exist for the organization, or does one need to be created?
4. **Roles:** is `staff` plus `admin` sufficient for the first release?
5. **Phones:** may these 3 employees use personal phones for Microsoft Authenticator?
6. **Administration:** who owns onboarding, offboarding and lost-phone recovery for these 3 accounts?
7. **Session policy:** approve the proposed short session/inactivity policy during implementation design.
8. **Security review:** approve an independent review before production patient data is made available remotely.

## 11. Approval recommendation

Approve **Option B: Microsoft Entra ID, Free tier, with Security Defaults enabled**, for the 3 named accounts — no paid Entra ID P1/P2 license is required to satisfy the stated goals of "no recurring cost" and "a real extra security layer."

Do not approve a frontend-only six-digit-code screen. Do not retain the existing shared administrator account as the normal production identity. Do not expose the sensitive application publicly until authentication, authorization, deployment hardening, backup/restore, and security review are completed together.

## 12. Source references

Official sources checked on 23 September 2026:

- [Microsoft Authenticator account and QR-code enrollment](https://support.microsoft.com/en-us/authenticator/how-to-add-your-accounts-to-microsoft-authenticator)
- [Microsoft Entra licensing](https://learn.microsoft.com/en-us/entra/fundamentals/licensing)
- [Microsoft Entra ID German plans and pricing](https://www.microsoft.com/de-de/security/business/identity-access/microsoft-entra-id)
- [Microsoft Entra security defaults](https://learn.microsoft.com/en-us/entra/fundamentals/security-defaults)
- [Microsoft Entra Conditional Access authentication strengths](https://learn.microsoft.com/en-us/azure/active-directory/authentication/concept-authentication-strengths)
- [Microsoft identity platform authorization-code flow with PKCE](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow)
- [Microsoft identity platform OpenID Connect](https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc)
- [TOTP standard, RFC 6238](https://www.rfc-editor.org/info/rfc6238/)

