# Project memory

## Product intent & audience

- GymOS: single-page gym owner dashboard with Overview / Members / Payments tabs.
- Data loaded from user-configured webhooks (n8n-style); falls back to built-in demo data.
- No Supabase or database integration exists; `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are unused. Treat adding a DB as a feature change, not a bug fix.
- Webhook URLs and theme settings stored in browser (localStorage). Reminders via WhatsApp/Telegram links assuming Indian (+91) phone numbers.

## Brand personality & voice

- Owner-facing operational tool; tone inferred as practical, functional, no marketing content.

## Visual design & UX direction

- Existing design is final: user explicitly prohibits any change to visual design, layout, colors, fonts, spacing, icons, or aesthetic. All fixes must stay inside logic/data-handling code.
- Members/payments tables already scroll horizontally on small screens; dialogs already shrink responsively — verified healthy, leave as-is.
- Dashboard uses loading/empty/error states with retry banners; dialogs include Settings, Add member, Record payment.

## Decisions, constraints & rationale

- Framework: Vite + React.
- Preserve design 100%; fix only functional bugs, runtime/console errors, and UI/UX glitches.
- Data-rendering hardening uses fallbacks ("—", "N/A", "0", empty arrays) rather than crashing on malformed webhook payloads — this is data safety, not a visual change.
- Known bug inventory identified in audit:
  - Malformed/missing dates from webhook render as "NaN undefined undefined" — needs safe fallback.
  - Duplicate cash-payment receipt IDs (collision in ID counter) breaks list keys.
  - Phone helper treats a 10-digit local number starting with "91" as already having country code → wrong reminder number.
  - Webhook settings "Clear all" clears fields but not error/feedback state consistently.
  - Unused import (`useMemo`) causing build warnings.
  - Renewal end-date calculation subtracts a day (`addPlanMonths`) — verify intent.
- Non-numeric amounts from webhooks should render as ₹0 rather than breaking totals.

## Open questions & assumptions

- Assumed browser-only storage of webhook URLs and demo-data default is intentional; user asked whether to move member/payment data to a connected database (awaiting answer).
- Assumed Indian (+91) phone prefix for reminders is acceptable; flexibility question pending.
- Whether the day-subtraction in renewal date calculation is intentional or off-by-one.