# Entlastungsleistung Rollout Plan (archived)

> **Superseded on 10 September 2026.** This document records the earlier annual-allowance proposal only. It is not active billing policy. Entlastungsleistung remains importable, is presumed fully covered at import, and becomes a private invoice only after a matched RZH correction is explicitly confirmed by staff. The €131 monthly allowance is reference information and never decides invoice eligibility. See `TECHNICAL_HANDOVER.md`, section 30, for the active process.

## Goal

Roll out a new Entlastungsleistung logic starting in **July 2026** without migrating or rewriting older invoices.

Current date at planning time: **June 17, 2026**.

Business decision for rollout:

- **June 2026 and earlier stay unchanged**
- **July 2026 (`072026`) is the first month under the new logic**
- Patients may still use **2025 carryover during June 2026**
- On **July 1, 2026**, only unused **2025** entitlement expires
- Unused **2026** entitlement remains available
- Starting in July 2026, every eligible patient receives **EUR 131 per month**

This document describes what to build, how to phase it, and how to avoid heavy migration.

## Adopted Business Rule

Use a **yewar-bucket** model.

- Each calendar year has its own Entlastungsleistung bucket.
- Each month adds `131.00` to that year's bucket.
- Usage reduces available balance.
- On July 1 of a new year, only the bucket from the **previous** calendar year expires.

Example:

- On June 30, 2026:
  - 2025 bucket may still contain carryover
  - 2026 bucket contains January-June accrual minus 2026 usage
- On July 1, 2026:
  - 2025 bucket expires
  - 2026 bucket remains
  - July 2026 adds another `131.00`

## Scope

In scope:

- New Entlastungsleistung balance tracking
- Automatic monthly crediting
- New invoice coverage calculation for Entlastungsleistung
- New rollout starting with July 2026
- One-time seed for 2026 balances
- UI changes to remove old legacy/new mark buttons

Out of scope:

- Rewriting June 2026 and earlier invoices
- Reconstructing exact historical 2025 carryover
- Heavy migration of prior billing rows

## Data Model

Use **one new collection/table only**.

Suggested name:

- `entlastung_year_balance`

Suggested fields:

- `patient_id`
- `entitlement_year`
- `credited_through_month`
- `accrued_amount`
- `used_amount`
- `remaining_amount`
- `manual_adjustment`
- `manual_adjustment_note`
- `expires_on`
- `logic_version`
- `created_at`
- `updated_at`

### Meaning of fields

- `entitlement_year`
  - Example: `2026`
  - One row per patient per entitlement year

- `credited_through_month`
  - Example: `072026`
  - Prevents double-crediting when backend is started multiple times

- `accrued_amount`
  - Total monthly credits added to that year bucket so far

- `used_amount`
  - Total covered Entlastungsleistung consumed from that year bucket

- `remaining_amount`
  - Current available amount in that year bucket

- `manual_adjustment`
  - One-time or ongoing correction for special cases

- `expires_on`
  - Example for year `2026`: `2027-06-30`

- `logic_version`
  - Example: `entlastung_bucket_v1`

## Why One Table Is Enough

One table is enough because:

- the system has no outside claims
- old months are frozen
- new logic starts from July 2026
- only balance state per year must be tracked

No second allocation table is required as long as the system recalculates consistently and updates `used_amount` from the generated/covered Entlastungsleistung events.

## Seed Strategy

### Go-live boundary

Use **July 2026** as the start of the new logic.

That means:

- June 2026 can still use 2025 carryover under the old world
- July 2026 starts the new tracked bucket system

### Seed only the 2026 bucket

Because pre-July months remain untouched, do not migrate older invoices.

Create a `2026` row for every eligible patient before July processing.

Initial seed assumptions:

- `accrued_amount = 6 * 131 = 786`
- `used_amount = total Entlastungsleistung covered in Jan-Jun 2026`
- `manual_adjustment = 0` by default
- `remaining_amount = max(0, accrued_amount - used_amount + manual_adjustment)`
- `credited_through_month = 062026`
- `expires_on = 2027-06-30`

### Important note on `used_amount`

Use the historical amount that was actually **covered by entitlement**, not always raw service total.

Recommended rule:

- `used_amount += historical sum_covered`

Do not blindly use `sum_total` for history because that would overstate entitlement consumption when a patient already paid part privately.

### Manual correction support

Because historical carryover from 2025 is not known exactly, keep manual correction available.

Use:

- `manual_adjustment`
- `manual_adjustment_note`

This allows correcting patients whose actual June 30, 2026 balance is known to differ from the reconstructed amount.

## Automatic Monthly Crediting

No scheduler is required.

Instead, add a backend helper:

- `ensure_entlastung_credit_through(target_month)`

Run it:

- on backend startup
- before Entlastungsleistung processing
- before Entlastungsleistung invoice generation

### Behavior

For each patient and target month:

1. Find the row for that patient's `entitlement_year`.
2. Compare `credited_through_month` with `target_month`.
3. Add `131.00` for each missing month in the same year.
4. Update:
   - `accrued_amount += 131 * missing_month_count`
   - `remaining_amount += 131 * missing_month_count`
   - `credited_through_month = target_month`

### Example

If a patient row has:

- `credited_through_month = 062026`

and the app is first used in September 2026:

- add July `131`
- add August `131`
- add September `131`

Then:

- `accrued_amount += 393`
- `remaining_amount += 393`
- `credited_through_month = 092026`

This is the correct lazy-credit model for an app that may only be opened once per month or less.

## Expiry Rule

Expiry should happen per year bucket.

Rule for year `Y`:

- bucket `Y` expires on **June 30 of year `Y + 1`**

Examples:

- `2025` bucket expires on `2026-06-30`
- `2026` bucket expires on `2027-06-30`

Operationally:

- June 2026 still allows 2025 carryover
- July 2026 must not use 2025 carryover anymore

Implementation options:

- easiest: simply never create a 2025 tracked bucket for the new system, because pre-July remains frozen
- tracked system starts with 2026 bucket only

This keeps rollout simple while respecting the business boundary.

## Entlastungsleistung Coverage Algorithm

For any Entlastungsleistung event in month `M >= 072026`:

1. Call `ensure_entlastung_credit_through(M)`.
2. Load the patient's row for year `YYYY(M)`.
3. Available credit = `remaining_amount`.
4. Calculate:
   - `covered = min(sum_total, remaining_amount)`
   - `owed = sum_total - covered`
5. Update the year row:
   - `used_amount += covered`
   - `remaining_amount -= covered`
6. Persist billing values:
   - `sum_covered = covered`
   - `amount_owed = owed`
7. Generate private invoice only if `amount_owed > 0`.

### Operational consequence

- If a patient has enough balance, a large monthly service can still be fully covered.
- If not enough balance exists, only the uncovered remainder becomes invoiceable.

## Required Backend Changes

### 1. New collection/repository

Add repository and CRUD for:

- `entlastung_year_balance`

Required operations:

- create seed row
- find row by `patient_id` and `entitlement_year`
- increment monthly accrual
- apply usage
- set manual adjustment

### 2. Seed helper

Add helper:

- `seed_entlastung_2026_balances()`

Responsibilities:

- create missing `2026` rows for eligible patients
- calculate `used_amount` from Jan-Jun 2026 historical Entlastungsleistung data
- set `credited_through_month = 062026`

### 3. Monthly credit helper

Add helper:

- `ensure_entlastung_credit_through(target_month)`

Responsibilities:

- create missing annual row for target year if needed
- add missing `131` month credits
- never double-add same month

### 4. Invoice selection logic

Replace old Entlastungsleistung decision rules:

- remove monthly `>125` logic
- remove yearly cumulative `>1500` logic

New rule:

- calculate covered amount from balance
- only mark invoice as needed when `amount_owed > 0`

### 5. Safe recomputation

For months `>= 072026`, recomputation must be deterministic.

Rule:

- if an Entlastungsleistung record for a patient/month is edited, recalculate that patient's balance and owed amount for that month before regenerating the invoice

No need to recalculate June 2026 and earlier.

## Required Frontend Changes

### Remove old buttons

Deprecate:

- `Markieren (new logic - yearly cumulative)`
- `Markieren (legacy logic - >125 EUR/month)`

### Replace with one flow

Preferred option:

- no separate Entlastungsleistung mark button at all
- Entlastungsleistung balance check runs automatically before generation

Alternative:

- one button only:
  - `Markieren Entlastungsleistung (Guthabenlogik)`

### Add balance visibility

Recommended patient/invoice UI fields:

- entitlement year
- credited through month
- accrued amount
- used amount
- remaining amount
- amount covered for this invoice
- amount privately owed for this invoice
- optional manual adjustment

### Edit screen clarity

On the invoice editing screen:

- show `Leistungssumme`
- show `Abgedeckter Betrag`
- show `Privat offen`

The UI should not imply that raw service total equals owed amount.

## Rollout Phases

## Phase 1: June 2026 preparation

Target window:

- now through June 30, 2026

Tasks:

- add new collection
- implement repository
- implement `seed_entlastung_2026_balances()`
- implement `ensure_entlastung_credit_through()`
- add dry-run report for all patients
- do not change live billing behavior yet

Deliverable:

- report showing reconstructed 2026 balances as of `2026-06-30`

## Phase 2: Seed validation

Tasks:

- review seeded balances patient by patient
- apply `manual_adjustment` where needed
- confirm reconstructed `used_amount` source is correct

Deliverable:

- approved 2026 opening balances for July go-live

## Phase 3: July 2026 go-live

Target month:

- `072026`

Tasks:

- activate new Entlastungsleistung logic only for months `>= 072026`
- add July `131` via `ensure_entlastung_credit_through(072026)`
- use balance-based coverage
- generate invoices only when `amount_owed > 0`

Deliverable:

- first production month using the new model

## Phase 4: UI cleanup

Tasks:

- remove legacy/new mark buttons
- show year-bucket balance fields in UI
- optionally add manual adjustment admin view

Deliverable:

- simplified processing flow

## Phase 5: Stabilization

Tasks:

- verify July invoices
- verify August monthly credit carry-forward
- verify no double crediting on repeated backend starts
- verify PDF values match stored `sum_covered` and `amount_owed`

Deliverable:

- stable monthly Entlastungsleistung process

## Testing Checklist

- Patient with no 2026 usage
  - seed should produce `786` remaining at June end
  - July should become `917`

- Patient with partial 2026 usage
  - seed should produce `786 - used_amount`

- Patient with usage exceeding `786`
  - seed should floor remaining to `0`
  - July should become `131`

- Repeated backend startup in same month
  - must not double-add `131`

- Skipped month usage
  - opening backend in later month must add all missed monthly credits

- Entlastungsleistung fully covered
  - no private invoice generated

- Entlastungsleistung partially covered
  - invoice generated only for residual owed amount

- Manual adjustment applied
  - remaining balance should reflect adjustment

## Open Decisions

- Which historical field should seed `used_amount` for Jan-Jun 2026:
  - recommended: historical `sum_covered`

- Which patients are considered eligible for seeding:
  - all existing patients
  - or only patients with qualifying home-care setup / care level

- Where manual balance adjustments should be managed:
  - admin screen
  - CSV import
  - one-off script

## Recommended Final Decision Set

- New logic starts in **July 2026**
- June 2026 and earlier remain untouched
- One new collection only: `entlastung_year_balance`
- Seed only the `2026` bucket
- Start with `credited_through_month = 062026`
- Add monthly `131` lazily on backend startup and before processing
- Use balance-based coverage for Entlastungsleistung from `072026` onward
- Keep manual adjustment support for edge cases
