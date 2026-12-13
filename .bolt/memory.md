# Project memory

## Product intent & audience

- GymOS: single-page gym owner dashboard with Overview / Members / Payments tabs.
- Architecture (user-mandated): n8n automation backend writes all metrics, members, payments, and logs into Supabase tables; dashboard reads from Supabase. Database table/column schemas must not be altered — n8n writes to them directly.
- Action buttons (reminders, add member, record payment/renew, sync) POST to n8n webhook URLs with original payloads. Webhook URLs managed in settings panel, stored in browser (localStorage); an empty URL skips that automation.
- Sync button pings the Fetch Data webhook (hinting n8n to push fresh data), then re-reads the database.
- Reminders via WhatsApp/Telegram webhooks; India-only (+91) numbers — user confirmed desired.
- Falls back to zeros/"No members match"/"No payments" states when n8n hasn't sent data yet; retry banner only if the Supabase connection itself fails.

## Brand personality & voice

- Owner-facing operational tool; practical, functional tone, no marketing content.

## Visual design & UX direction

- Existing design is final: user prohibits any change to visual design, layout, colors, fonts, spacing, icons, or aesthetic. All work stays in logic/data-handling code.
- Tables scroll horizontally on small screens; dialogs shrink responsively — verified healthy, leave as-is.
- Loading spinners on action buttons while submitting/syncing; buttons disabled during flight to prevent double-fires.
- Clear success/error toasts on every action (e.g., "WhatsApp reminder sent to…", readable message when a webhook is blocked or unreachable).
- Dialogs for Settings, Add member, Record payment; empty/loading/error states with fallback values ("—", "N/A", ₹0, 0, "No data").

## Decisions, constraints & rationale

- Framework: Vite + React. Preserve design 100%; fix only functional bugs, data safety, and wiring.
- Dashboard is read-only w.r.t. n8n-written data; app-side writes (add member, record payment) save to Supabase first, then POST to the corresponding webhook with unchanged payloads.
- Keep all existing webhook URLs, payloads, and environment variables intact; never restate them in code/memory beyond references.
- Data-rendering hardening uses fallbacks rather than crashing on malformed or absent data — treated as data safety, not a visual change.
- Completed fixes (verified via type checker, 6 tests, prod build, lint — zero errors):
  - Webhook wiring restored/verified for reminders, add member, record payment, sync; CORS/failure handling so blocked webhooks show readable errors instead of silent failure.
  - Safe date fallback for malformed/missing dates; non-numeric amounts render as ₹0; all rendered fields have fallbacks.
  - Duplicate cash-payment receipt IDs fixed (was breaking list keys).
  - Phone helper no longer misroutes 10-digit numbers starting with "91".
  - Settings "Clear all" clears error/feedback state consistently; unused `useMemo` import removed.
  - Dialog double-submit protection confirmed in place.
- Supabase with row-level security; DB security posture verified correct. Reminder buttons fire webhooks; no direct messaging service in app.

## Open questions & assumptions

- Renewal end-date calculation subtracts a day (`addPlanMonths`) — intent unverified; likely off-by-one but unchanged.
- Exact n8n workflow behavior (payload expectations, timing of writes) inferred from existing code; untested against the live n8n instance.
- Database schema/RLS policy details may need review if members or roles expand beyond single-owner use.