# GymOS — Owner Management Console

## Goal

Replace the current home-page placeholder with a complete, demo-ready gym owner console. The app will provide Overview, Members, and Payments views, plus member, payment, notification, theme, sync, and webhook-configuration interactions. Live data will flow through the owner-configured n8n webhook URLs; the app will not add its own database.

## User experience

- Build one focused dashboard with a compact top bar, GymOS wordmark and geometric mark, three navigation tabs, sync, light/dark toggle, settings, Record Payment, and Add Member actions.
- Match the brief's quiet, high-craft direction: warm neutral light mode, matte zinc dark mode, emerald action/revenue accent, hairline borders, spacious layouts, clear typography, and tabular currency figures. Use semantic color tokens in both themes and Inter typography.
- Show a Demo Mode badge when no webhook endpoints are configured. Keep the desktop dashboard uncluttered and adapt the navigation, cards, tables, and action controls for phone screens.
- Overview: four KPI cards for members, this-month revenue and today's revenue, dues, and follow-up count; a prioritized action queue; and simple horizontal payment-mode totals.
- Members: searchable directory, All / Active / Expiring Soon / Expired filters, membership details, balance, and Pay / Renew plus WhatsApp and Telegram actions.
- Payments: searchable newest-first ledger with date in IST, member, plan, payment mode, and INR amount.
- Store active tab, member search, and status filter in the URL so views can be linked and refreshed without losing context.

## Behavior and data

- Seed 8 clearly fictional Indian members and 10 sample payments for a useful first visit. Use the specified 1-, 3-, 6-, and 12-month plans and fees, INR Indian digit grouping, and DD MMM YYYY dates.
- On page load and Sync, call the configured Fetch Data URL with GET and expect `{ members, payments }`. If that URL is blank, use demo data; if a configured live request fails or returns invalid data, show a clear error and retry option rather than silently presenting demo data as live.
- Derive membership attention from expiry dates and outstanding balances. Count each member once in Needs Follow-Up; include expired, expiring within seven days, and members with a positive balance. For the action queue, prioritize expiry status before a due-balance badge.
- Add Member modal: collect name, +91 phone, plan, start date, plan fee, amount paid, and payment mode; calculate balance due; validate required values and non-negative payment amounts. POST to the configured registration URL, then update the screen and ledger on success.
- Record Payment / Renew modal: select a member, choose Renew Plan or Clear Pending Balance, enter amount and mode, and choose a plan when renewing. Preserve unused time: an active member's renewal starts the day after the current expiry date; an already-expired member restarts today. POST to the configured payment/ledger URL; on success update balance, expiry, KPIs, and the ledger.
- WhatsApp and Telegram actions POST the specified `{ toPhone, memberName, channel, message }` contract to the notification URL, normalize the phone to digits with India's `91` prefix, and confirm the named member in a toast.
- Save the four endpoint URLs in browser local storage. For any action whose URL is blank, simulate the action in local app state and explicitly show “Demo Mode: Action simulated locally”. Do not claim a live webhook succeeded when a request fails.
- Persist the theme choice locally. Read browser storage only after hydration so server rendering stays consistent.
- Show request progress and actionable errors. Direct browser-to-n8n requests require the configured webhook to allow this app's origin; surface CORS/network failures instead of masking them.

## Implementation order

1. Define typed member/payment records, demo fixtures, INR/IST formatting, expiry and balance calculations, and focused unit tests for the owner-facing business rules.
2. Replace the home placeholder with the responsive dashboard shell and three URL-backed views; add semantic light/dark tokens, app metadata, and the GymOS mark/favicon.
3. Implement the settings drawer, endpoint persistence, initial/sync loading, demo behavior, and clear connection/error states.
4. Implement member registration, payment/renewal, notification actions, and the resulting in-memory updates and toasts.
5. Run the project checks, exercise key flows with the test suite, and verify desktop and phone layouts in the running preview.

## Technical details

- Preserve the existing TanStack Start and React project structure; implement the dashboard in the existing `/` route and shared UI/data helpers in the existing source folders. Do not introduce another router or a new backend.
- Use browser fetch for configured n8n webhooks because each owner supplies their own endpoint. Treat non-2xx responses and malformed fetch data as visible failures; use the documented payload contracts and handle empty/missing webhook URLs as demo actions.
- Use native app state for fetched/demo records; only webhook URLs and theme preference persist in local storage. A live refresh re-reads the source of truth from n8n.
- Use the supplied visual values as the target palette, converted into the project's required OKLCH design tokens. Keep CSS and component colors semantic rather than hard-coded utility colors.
- No Lovable Cloud database, sign-in, Google Sheets connector, or n8n connector setup is needed for this design: the app connects to the owner's already-configured webhook URLs, and n8n remains responsible for Google Sheets automation.
- Preserve accessible labels, keyboard-operable dialogs/drawer, table semantics, and visible focus treatment.