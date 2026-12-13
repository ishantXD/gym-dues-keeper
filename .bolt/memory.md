# Project memory

## Product intent & audience

- GymOS: single-page gym owner dashboard with Overview / Members / Payments tabs.
- Data now stored in Supabase (two tables: members, payments) with row-level security; adds, payments, renewals, and dues persist across refreshes/devices. Falls back to sample data on connection failure with a visible retry banner.
- Webhook URLs and theme settings stored in browser (localStorage). Reminders via WhatsApp/Telegram links, India-only (+91) numbers — user confirmed this is desired.

## Brand personality & voice

- Owner-facing operational tool; practical, functional tone, no marketing content.

## Visual design & UX direction

- Existing design is final: user prohibits any change to visual design, layout, colors, fonts, spacing, icons, or aesthetic. All work stays in logic/data-handling code.
- Members/payments tables scroll horizontally on small screens; dialogs shrink responsively — verified healthy, leave as-is.
- Loading/empty/error states with retry banners; dialogs for Settings, Add member, Record payment.

## Decisions, constraints & rationale

- Framework: Vite + React. Preserve design 100%; fix only functional bugs and data safety.
- Data-rendering hardening uses fallbacks ("—", "N/A", ₹0, empty arrays) rather than crashing on malformed data — treated as data safety, not a visual change.
- Completed fixes (all verified via type checker, 6 tests, prod build, lint — zero errors):
  - Safe date fallback for malformed/missing dates (was "NaN undefined undefined").
  - Non-numeric amounts render as ₹0; all rendered fields have fallbacks.
  - Duplicate cash-payment receipt IDs fixed (was breaking list keys).
  - Phone helper no longer misroutes 10-digit numbers starting with "91".
  - Settings "Clear all" now clears error/feedback state consistently.
  - Removed unused `useMemo` import (build warnings gone).
  - Dialog double-submit protection confirmed in place.
- Supabase integration added per user decision; DB security posture verified correct.
- Messaging: reminder buttons only confirm member/number locally — no messaging service connected; live sending requires real integration work.

## Open questions & assumptions

- Renewal end-date calculation subtracts a day (`addPlanMonths`) — intent unverified; likely off-by-one but unchanged.
- Database schema/RLS policy details may need review if members or roles expand beyond single-owner use.