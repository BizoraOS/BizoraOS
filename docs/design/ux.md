# UX specification

- **Status:** Design. Built so far: the app shell (`/`), the theme,
  `/dev/components`, `/login`, `/signup`, `/forgot-password`,
  `/verify-email`, `/onboarding`, the `(dashboard)` app shell (sidebar, top
  bar, breadcrumbs, `PageShell`) and a placeholder `/dashboard`.
- **Date:** 2026-12-07
- **Related:** [PRD](../roadmap/prd.md), [API spec](../api/api-spec.md),
  [agents](../agents/agents.md), [AGENTS.md → UI](../../AGENTS.md).
- **Design system:** [design-system.md](design-system.md) (tokens and
  components), shown live at `/dev/components`.

## Principles

1. **Calm and certain.** Every screen answers "what's owed, what's paid, what
   needs me" without noise. Dense but readable: neutral grays, one indigo
   accent, hairline borders, tabular numbers.
2. **Money is never ambiguous.** Amounts always show their currency, use
   tabular numbers, and come from `formatMoney`. Statuses use words, never
   color alone.
3. **Humans approve, visibly.** Anything an agent prepares, and anything that
   moves money or emails a customer, is shown as a clear approval card with
   exactly what will happen.
4. **No crypto jargon.** People get paid in "USDC" into a "USDC wallet". They
   never see Stellar accounts, trustlines, XLM or keys ([microcopy](#microcopy)).
5. **Mobile is first-class.** Owners check payments on their phones; every page
   works at 360 px wide.

## Components

**In `@stellaros/ui` today:**

- `Button`, `Input`, `Label`, `Textarea`, `Select`
- `Field` (+ react-hook-form + zod)
- `Card`, `Table`, `Tabs`, `Badge`, `Avatar`, `Separator`, `Skeleton`
- `Dialog`, `Sheet`, `DropdownMenu`, `Tooltip`
- `Toaster` / `toast` (Sonner)
- `ThemeProvider`, `ThemeToggle`, `Checkbox`
- Design-system components: `PageHeader`, `StatCard`, `DataTable`,
  `EmptyState`, `LoadingState` + skeletons, `StatusBadge`, `MoneyDisplay`,
  `AddressDisplay`, `LineChart` / `BarChart` / `AreaChart`
  ([design-system.md](design-system.md))

Where page descriptions below say `Money` or `InvoiceStatusBadge`, use
`MoneyDisplay` and `StatusBadge` (with the invoice status mapping in
design-system.md).

**To add with the shadcn CLI** before the pages that need them:

| Component                                                         | Needed for                           |
| ----------------------------------------------------------------- | ------------------------------------ |
| `Sidebar`                                                         | App shell                            |
| `Command`                                                         | Command palette, customer picker     |
| `Popover` + `Calendar`                                            | Date pickers (issue and due dates)   |
| `Combobox` (Command + Popover)                                    | Customer picker on invoices          |
| `Checkbox`, `Switch`                                              | Settings, table selection            |
| `Alert`                                                           | Inline page errors, test-mode banner |
| `Breadcrumb`                                                      | Top bar on detail pages              |
| `Progress` / stepper                                              | Onboarding                           |
| `ScrollArea`                                                      | Agent transcript, long menus         |
| `QRCode` (app-level, using a small QR library: ask before adding) | Payment page                         |

---

## 1. Sitemap

Route groups follow `apps/web/src/app`: `(marketing)`, `(auth)` and
`(dashboard)`, plus `pay`, `onboarding` and `dev`. Roles: **All** = any member;
**A** = owner or admin; **O** = owner only.

| Route                            | Page                                         | Phase    | Roles                    | Mobile                                             |
| -------------------------------- | -------------------------------------------- | -------- | ------------------------ | -------------------------------------------------- |
| **Public**                       |                                              |          |                          |                                                    |
| `/`                              | Landing page                                 | MVP      | public                   | Single column                                      |
| `/legal/terms`, `/legal/privacy` | Legal                                        | MVP      | public                   | Single column                                      |
| `/pricing`                       | Pricing                                      | Post     | public                   | Stacked plan cards                                 |
| `/pay/[publicLinkId]`            | Invoice payment page (for payers)            | **MVP**  | public                   | Single column, QR moves below the details          |
| **Auth**                         |                                              |          |                          |                                                    |
| `/signup`                        | Create account                               | MVP      | public                   | Full-width form                                    |
| `/login`                         | Sign in                                      | MVP      | public                   | Full-width form                                    |
| `/verify-email`                  | Verify email                                 | MVP      | signed in                | Full-width                                         |
| `/forgot-password`               | Request a password reset email               | MVP      | public                   | Full-width form                                    |
| `/invite/[token]`                | Accept an invitation                         | MVP      | public → signed in       | Full-width                                         |
| **Onboarding**                   |                                              |          |                          |                                                    |
| `/onboarding`                    | Business profile → USDC wallet → invite team | MVP      | new owner                | Steps stack; one per screen                        |
| **App**                          |                                              |          |                          |                                                    |
| `/dashboard`                     | Dashboard                                    | MVP      | All (balance: A)         | Cards stack, 1 column                              |
| `/customers`                     | Customer list                                | MVP      | All                      | Table → list rows                                  |
| `/customers/[id]`                | Customer detail                              | MVP      | All                      | Tabs become a segmented control                    |
| `/invoices`                      | Invoice list                                 | MVP      | All                      | Table → list rows, filters in a sheet              |
| `/invoices/new`                  | Create invoice                               | MVP      | All                      | Single column; totals in a sticky footer           |
| `/invoices/[id]`                 | Invoice detail                               | MVP      | All                      | Actions in a bottom bar                            |
| `/invoices/[id]/edit`            | Edit draft                                   | MVP      | All                      | As create                                          |
| `/payments`                      | Incoming payments + Unmatched                | MVP      | A                        | List rows; assign in a full-screen sheet           |
| `/wallet`                        | USDC wallet: balance, activity, withdraw     | MVP      | A (withdraw: O)          | Balance card on top, list below                    |
| `/wallet/withdraw`               | Withdraw USDC                                | MVP      | O                        | Full-screen steps                                  |
| `/approvals`                     | Approvals inbox (agent actions, withdrawals) | MVP      | All (by required role)   | Cards, one per approval                            |
| `/agent`                         | Invoice Agent: ask, history                  | MVP      | All                      | Full-screen chat                                   |
| `/agent/runs/[id]`               | Agent run detail (transcript + approvals)    | MVP      | All                      | Full-screen                                        |
| `/notifications`                 | Notifications                                | MVP      | All                      | List                                               |
| `/settings/profile`              | Your profile, theme, sign-in                 | MVP      | All                      | Single column                                      |
| `/settings/business`             | Business profile, logo, timezone, currency   | MVP      | A                        | Single column                                      |
| `/settings/invoices`             | Numbering, due days, footer                  | MVP      | A                        | Single column                                      |
| `/settings/team`                 | Members and invitations                      | MVP      | A (admins: members only) | List rows                                          |
| `/settings/payouts`              | Saved payout addresses                       | MVP      | O                        | List rows                                          |
| `/settings/verification`         | Identity verification (KYC)                  | MVP      | O                        | Single column                                      |
| `/products`, `/products/[id]`    | Products                                     | Post     | All (edit: A)            | List rows                                          |
| `/inventory`                     | Stock levels and movements                   | Post     | All (adjust: A)          | List rows                                          |
| `/ledger`                        | Journal and accounts                         | Post     | A                        | List rows; horizontal scroll inside the table only |
| `/reports`                       | Aging, revenue, top customers, cash position | Post     | A                        | Charts full-width, stacked                         |
| `/settings/agents`               | Enabled agents, budget                       | Post     | O                        | Single column                                      |
| `/settings/integrations`         | Outbound webhooks                            | Post     | O                        | List rows                                          |
| `/settings/billing`              | Plan and billing                             | Post     | O                        | Single column                                      |
| `/dev/components`                | Component gallery                            | dev only | —                        | Panels stack                                       |

The internal **admin console** (support, KYC review, risk) is post-MVP and
will not live in this app.

---

## 2. Navigation

### App shell

```
┌──────────────┬──────────────────────────────────────────────────────────┐
│ [Logo]       │  Invoices / INV-0042      [⌘K Search]  [+ New ▾] [✦] [🔔] [AB] │  ← top bar
│ Adaeze Studio▾│──────────────────────────────────────────────────────────│
│              │                                                          │
│ OVERVIEW     │                    page content                          │
│  Dashboard   │                  (max-width 1200px,                      │
│ SALES        │                   24–32px padding)                       │
│  Customers   │                                                          │
│  Invoices    │                                                          │
│ MONEY      A │                                                          │
│  Payments  3 │                                                          │
│  Wallet      │                                                          │
│ ASSISTANT    │                                                          │
│  Invoice Agent│                                                         │
│  Approvals 2 │                                                          │
│ ─────────    │                                                          │
│  Settings    │                                                          │
│  Help        │                                                          │
└──────────────┴──────────────────────────────────────────────────────────┘
```

**Sidebar** (240 px, collapsible to icons with tooltips; `Sidebar` component).
Driven by one typed config, `apps/web/src/components/app-shell/nav.ts`: adding a
page is one line there. Only live pages are listed; unbuilt MVP and post-MVP
items stay in the config but are hidden (AGENTS.md, Hackathon scope).

| Group      | Items                                                                                         | Notes                                                                                                 |
| ---------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| _(top)_    | Business switcher                                                                             | Name and logo; dropdown lists the user's businesses (accountants serve several) and "Create business" |
| Overview   | Dashboard, AI Assistant                                                                       |                                                                                                       |
| Sales      | Customers, Invoices (badge: overdue count), Payments (badge: unmatched count; A)              | Items above the user's role are hidden, not just disabled                                             |
| Operations | Inventory (post-MVP)                                                                          |                                                                                                       |
| Finance    | Wallet (A), Bookkeeping (post-MVP; A), Reports (post-MVP; A)                                  |                                                                                                       |
| _(end)_    | Settings                                                                                      | Unlabelled group                                                                                      |
| _(footer)_ | Help (a `mailto:` link, shown once a support address is set); the user menu is in the top bar |                                                                                                       |

The active item uses `bg-accent` plus a medium font weight, and badges use the
`secondary` variant. Navigation never relies on color alone.

**Top bar:**

Built in `apps/web/src/components/app-shell/top-bar.tsx`. Anything that leads to
an unbuilt page stays hidden until that page is live (`PAGES` and
`ASSISTANT_PANEL` in `nav.ts`).

| Element          | Behavior                                                                                                                                              |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Breadcrumbs      | From the route; detail pages will show `Invoices / INV-0042`                                                                                          |
| Search (⌘K)      | Opens the command palette                                                                                                                             |
| ✦ Ask AI         | Opens the AI Assistant in a right-side `Sheet` from any page. Hidden until the assistant is built                                                     |
| Network badge    | Off mainnet, a warning-colored **Test mode** badge; its tooltip says "Payments use test USDC with no real value." Nothing on mainnet                  |
| 🔔 Notifications | Unread count (live) and a `DropdownMenu` with the latest 10 and "Mark all as read". Clicking one marks it read and opens its link if that page exists |
| Theme            | `ThemeToggle` (from 640 px; on phones use the palette's Theme commands)                                                                               |
| Avatar           | Profile, Settings (once those pages exist), Sign out                                                                                                  |

**Command palette** (`Command` in a `Dialog`, ⌘K / Ctrl K, or `/` when not in
an input):

| Section | Results                                                                                |
| ------- | -------------------------------------------------------------------------------------- |
| Go to   | Every page the role can access                                                         |
| Create  | New invoice, New customer, Ask Invoice Agent, Withdraw (owner)                         |
| Search  | Customers by name or email, invoices by number or customer (first 5 each; Enter opens) |
| Agent   | Typing a sentence offers "Draft with Invoice Agent: '…'"                               |
| Theme   | Light, Dark, System                                                                    |

### Mobile navigation (< 768 px)

- The sidebar becomes a left `Sheet`, opened from the menu button at the start
  of the top bar. It holds the business switcher and every nav item, and closes
  when an item is picked.
- The top bar keeps the menu button, breadcrumbs, search (palette in full
  screen) and notifications.
- Primary page actions sit in a sticky bottom action bar above the tab bar.
  Touch targets are at least 44 × 44 px.

---

## 3. Key user flows

### 3.1 Sign-up to first invoice (target: under 5 minutes, PRD activation metric)

1. **Landing (`/`)**: "Get paid by clients abroad in minutes" → **Start free**.
2. **Sign up (`/signup`)**: Google, or full name, email and password (with a
   strength meter) and confirm password. Accepting the terms is a checkbox
   linked to `/legal/terms` (not pre-ticked). `GET /v1/me` creates
   `users/{uid}`; the client never writes it. Google sign-ups are verified
   already and go straight to onboarding.
3. **Verify email** (`/verify-email`, email sign-up only): "Check your
   inbox". The page notices the link was clicked (it checks every 5 s while
   visible) and continues to onboarding. A "Resend" button is available after
   30 s, also across reloads.
4. **Onboarding step 1, Business (`/onboarding`)**: business name, type,
   country (pre-filled from the browser locale, e.g. Nigeria), currency you
   invoice in (USD or USDC; helper text explains USDC). The time zone comes
   from the browser. Logo is optional and can be skipped. A live invoice
   preview shows on the right (desktop) or in a sheet (mobile).
5. **Onboarding step 2, Team**: team size and what to do first, which
   personalise the dashboard.
6. **Onboarding step 3, Payments**: USDC explained in plain words. Creating
   the USDC wallet ships in Phase 4: until then the wallet card says **Coming
   next** and the owner continues with **Skip for now**. When it ships: "We're
   setting up your USDC wallet so clients can pay you." It shows progress
   (usually under 10 s), then **"Ready to receive USDC ✓"**. On failure: "We
   couldn't finish setting up your wallet. We'll keep trying; you can continue
   and create invoices meanwhile." Then a **Done** screen with next steps.
   Inviting the team is a next step, not an onboarding step.
7. **Dashboard**: the first-run empty state offers two primary paths:
   **Create your first invoice** and **Describe it to the Invoice Agent**.
8. **Create invoice (`/invoices/new`)**:
   1. Pick or create a customer (a combobox with "+ New customer" inline in a
      `Dialog`: name and email are enough).
   2. Add line items (description, quantity, price); totals update live from
      `POST /v1/invoices/preview-totals`.
   3. Set due date (defaults from settings: "Due in 14 days").
   4. **Save draft** (secondary) or **Review & send** (primary).
9. **Review & send**: a `Dialog` shows the email preview: to, subject, amount,
   due date, payment link. Confirm with **Send invoice**. Toast: "INV-0001 sent
   to Acme Ltd." The invoice page shows **Sent** with the payment link and
   "Copy link".

### 3.2 Receiving a USDC payment

**Payer (no account, `/pay/[publicLinkId]`):**

1. Opens the link from the email: business logo and name, invoice number,
   line items, **Amount due: 2,400.00 USDC**, due date.
2. **How to pay** (tabs):
   - **Pay with a Stellar wallet**: a "Open in wallet" button (SEP-7 link)
     and a QR code.
   - **Pay manually**: the wallet address, amount and **payment reference**,
     each with a copy button. A warning: "Include the payment reference, or
     your payment can't be matched automatically."
3. **"I've paid"** button triggers a check. The page shows
   "Waiting for payment…" with a spinner, then **Paid ✓**, usually within
   seconds of the payment confirming. The page is a `aria-live` region.
4. Partial payment: "Received 1,000.00 of 2,400.00 USDC. 1,400.00 USDC still
   due," with the same payment details.

**Business (owner/admin):**

5. A toast and notification: "Acme Ltd paid INV-0042: 2,400.00 USDC." The
   invoice row flips to **Paid** live, with no refresh.
6. The dashboard updates _Paid this month_ and the _USDC balance_.
7. **Payment without a reference** goes to **Payments → Unmatched** (badge
   count on the sidebar). The row shows amount, sender and time, plus
   suggested invoices ranked by exact amount and known sender. **Assign to
   invoice** opens a side-by-side confirmation (payment ↔ invoice amounts)
   before confirming.
8. Overpayment: the invoice is marked **Paid** with a note "Overpaid by
   50.00 USDC," and the payment is flagged for review (refunds are post-MVP).

### 3.3 Approving an agent action

1. The Invoice Agent drafts a reminder for an overdue invoice (scheduled) or
   the user asks: "Send INV-0042 to Acme."
2. The run reaches **Waiting for approval**. A notification says "Invoice
   Agent needs your approval: Send INV-0042 to Acme Ltd," the Approvals badge
   increments, and the dashboard shows an "Needs your approval" card.
3. **Approvals (`/approvals`)** lists cards. Each card shows:
   - **What will happen**, in plain words: "Email invoice INV-0042 to
     ap@acme.example";
   - the exact preview: recipient, subject, body, amount and due date;
   - **Why**: the agent's one-line reason, and a "See how the agent got
     here" link to the run transcript;
   - the expiry: "Expires in 6 days".
4. Actions: **Approve** (primary), **Edit first** (opens the draft; approving
   then sends the edited version), and **Reject** (optional reason).
5. Money actions (withdrawals proposed by the Payment Agent, post-MVP) also
   require a fresh sign-in if the last one was more than 5 minutes ago:
   "For your security, confirm it's you." Only owners see the Approve button.
   Others see "Waiting for the owner".
6. After approving: toast "Sent to Acme Ltd." The card moves to _Recent
   decisions_, and the run shows **Completed**.
7. If the underlying data changed after the request was made (e.g. the
   invoice was edited): "This request is out of date. Ask the agent to prepare
   it again." Nothing is executed.

---

## 4. MVP pages

Common states, unless a page says otherwise:

- **Loading:** `Skeleton` blocks shaped like the final layout (no spinners
  for page loads), shown after 200 ms to avoid flicker.
- **Error:** an inline `Alert` in the content area: "We couldn't load your
  invoices. **Try again**." Support details: "Reference: 3fK9…" (the
  `requestId`). The rest of the app stays usable.
- **Forbidden:** the 403 page ("You don't have access to this page. Ask an
  owner or admin of this business if you need it."), shown by
  `<RequireRole minimum="…" page>` if a member deep-links into a money page.
  Actions above the user's role are hidden (`<RequireRole>` / `useRole()`).
- **Not found:** the 404 page (`app/not-found.tsx`), with a link to the
  dashboard.
- **Offline:** a top `Alert`: "You're offline. Changes will be saved when
  you're back." Forms disable submit.
- **Form errors:** per field via `FieldError` (zod messages), and a
  summary at the top when more than 2 fields fail. Focus moves to the first
  invalid field.

### Landing `/`

- **Purpose:** explain the value in one screen and convert to sign-up.
- **Layout:** hero (headline, one-line subhead, **Start free** button,
  product screenshot), 3 benefit cards (Get paid in minutes · Hold dollars ·
  Let the agent do the chasing), a "How it works" row in 3 steps, an FAQ
  (What is USDC? Do my clients need crypto? Fees?), and a footer with legal
  links.
- **Components:** `Button`, `Card`, `Separator`, `Tabs` (FAQ alternative), `ThemeToggle`.
- **Empty/loading/error:** static.
- **Mobile:** single column; hero image below the text; sticky **Start free**.

### Sign up / Sign in / Forgot password / Verify email

- **Purpose:** get into the app with minimum friction.
- **Layout:** split screen (the `(auth)` layout). Left: logo, theme toggle and
  the form (max 384 px): title, **Continue with Google**, a separator
  labelled "or", the email form, and a link to the other auth page. Right, on
  a muted panel: what StellarOS does, in three points. Below 1024 px the
  panels stack, form first.
- **Components:** `Field` (incl. `FieldSeparator`, `FieldError`), `Input`,
  `Button`, `LoadingState`, `ThemeToggle`.
- **Redirects:** `/login?returnTo=<path>` returns to `returnTo` (same-site paths only)
  or `/dashboard`. Signed-in visitors to `/login` or `/signup` are sent on
  immediately, to `/verify-email` if their email isn't verified yet.
- **Sign up:** passwords need 8+ characters and at least "Fair" on the
  strength meter (bar plus a text label: Too short, Weak, Fair, Good,
  Strong).
- **Forgot password:** always confirms "If an account uses {email}, we've sent
  it a link…", whether or not the account exists. Firebase's reset page
  returns the user to `/login`.
- **Empty:** n/a.
- **Loading:** the button shows a spinner and "Signing in…"; both sign-in
  buttons and the fields are disabled, so nothing submits twice.
- **Error:** "Email or password is incorrect." (never which one), and "Too many
  attempts. Try again in a few minutes." Google popup closed: no error. Every
  other code has its own message (`features/auth/auth-error-message.ts`).
- **Mobile:** full-width card; autofill and the right `autocomplete` and
  `inputmode` attributes.

### Accept invitation `/invite/[token]`

- **Purpose:** join a business as admin or member.
- **Layout:** card: "Adaeze invited you to join **Adaeze Studio** as
  **Member**." Explains what members can do. **Accept** (signs up or in
  first if needed).
- **Error:** expired → "This invitation has expired. Ask Adaeze to send a new
  one." Wrong email → "This invitation was sent to c•••@studio.example. Sign in
  with that email."
- **Mobile:** full width.

### Onboarding `/onboarding`

- **Purpose:** create the business and personalise the app; set up payments.
- **Steps:** a progress indicator ("Step 1 of 4": Business, Team, Payments,
  Done) at the top.
  1. **Business:** name, type, country (pre-filled from the browser locale),
     currency you invoice in (USDC or USD, with helper text explaining USDC),
     optional logo (PNG, JPEG or SVG up to 1 MB, uploaded to Cloud Storage
     through a signed URL). The time zone comes from the browser. A live
     invoice preview shows on the right (desktop) or behind a "Preview
     invoice" button that opens a `Sheet` (mobile). **Continue** creates the
     business (`POST /v1/businesses`).
  2. **Team:** team size and what to do first (send invoices, get paid in
     USDC, track inventory), which order the dashboard's next steps.
  3. **Payments:** USDC explained in plain words, then the USDC wallet card,
     shown as **Coming next** until Phase 4, and **Skip for now**.
  4. **Done:** next steps ordered by the chosen goals, and **Go to
     dashboard**.
- **Resuming:** step 1's answers are kept as a draft in the browser until the
  business exists; after that each step is saved on the business
  (`onboardingStep`), and returning owners continue where they stopped.
- **Redirects:** a signed-in user with no business, or an owner whose active
  business hasn't finished onboarding, is always sent here (the `(dashboard)`
  layout). `/onboarding?new=1` adds another business.
- **Components:** `Field`, `Input`, `Select`, `Checkbox`, `Card`, `Badge`,
  `Button`, `Sheet`, `LoadingState`.
- **Error:** business save fails → inline error, answers kept. Logo upload
  fails → a toast ("You can add it later in Settings"); onboarding continues.
- **Mobile:** one column; the preview opens in a `Sheet`.

### Dashboard `/dashboard`

Built (`features/dashboard/dashboard-home.tsx`, `GET /v1/dashboard/summary`):
the stat cards (Revenue this month, Outstanding, Overdue, USDC wallet balance;
members see only Outstanding and Overdue), each with the change vs the same
point last month; "Needs your attention" (overdue invoices, approvals,
payments without a reference, failed transactions); and quick actions (New
invoice, Add customer, Request payment) in the header once their pages exist.
Recent activity is not built yet.

- **Purpose:** at a glance, what's owed, overdue and paid, the balance, and
  what needs me (PRD 5.1).
- **Layout:**
  - **Row 1:** 4 stat `Card`s: Outstanding · Overdue (count and amount,
    destructive accent on the number only) · Paid this month · USDC balance
    (owner/admin only).
  - **Row 2:** "Needs your attention" (pending approvals, unmatched
    payments, invoices overdue more than 30 days) on the left, recent
    activity on the right.
  - **Row 3:** "Recent invoices" `Table` (5 rows) with a "View all" link.
- **Components:** `Card`, `Money`, `Badge`, `InvoiceStatusBadge`, `Table`,
  `Button`, `Avatar` (customers).
- **Empty (new business):** the stat cards show `0.00`. In place of rows 2–3,
  a large `EmptyState`: "Send your first invoice," with **Create invoice** and
  **Describe it to the Invoice Agent**, plus a 3-step checklist (Business
  set up ✓, Wallet ready ✓, First invoice).
- **Loading:** four card skeletons, then list skeletons.
- **Error:** each card fails independently ("Couldn't load · Retry"), so one
  failing report doesn't blank the page.
- **Mobile:** stat cards in a 2 × 2 grid (balance first for owners), then
  attention, recent invoices as list rows, and activity collapsed behind "Show
  activity".
- **Members** see their invoices' stats and no balance card.

### Customers `/customers`

- **Purpose:** find and manage who you bill.
- **Layout:** header with title, search `Input` ("Search by name or email")
  and a **New customer** button. A `Table` with Name (avatar + company),
  Email, Outstanding, Overdue, and Last invoice. A `Tabs` filter: Active ·
  Archived. Cursor pagination with a "Load more" button.
- **Components:** `Table`, `Input`, `Button`, `Tabs`, `Avatar`, `Money`,
  `DropdownMenu` (row actions: New invoice, Edit, Archive), `Dialog` (new and
  edit customer form with `Field`s).
- **Empty:** "No customers yet. Add the people and companies you invoice."
  with **Add customer**. Search with no results: "No customers match 'acm'."
- **Loading:** 8 table-row skeletons.
- **Error:** standard.
- **Mobile:** rows become two-line list items (name / outstanding). The new
  customer form opens in a full-screen `Sheet`.

### Customer detail `/customers/[id]`

- **Purpose:** everything about one customer: contact details, money owed
  and invoice history (PRD 2.2).
- **Layout:** a header with name, company, email (copy), **New invoice** and
  a `DropdownMenu` (Edit, Archive). 3 stat cards (Outstanding, Overdue, Paid
  all-time). `Tabs`: Invoices (table) · Details (address, tax ID, notes).
- **Components:** `Card`, `Tabs`, `Table`, `InvoiceStatusBadge`, `Money`, `Button`, `DropdownMenu`.
- **Empty:** "No invoices for Acme Ltd yet." with **Create invoice**.
- **Loading:** header and table skeletons.
- **Error:** standard. Not found → "This customer doesn't exist or was
  deleted," with a link back.
- **Mobile:** stats as 1 row, horizontally scrollable; tabs become a segmented
  control; invoices as list rows.

### Invoices `/invoices`

- **Purpose:** track every invoice and its status.
- **Layout:**
  - **Header:** title, **New invoice** button, and an **Export CSV** button
    (admin/owner, PRD 3.5).
  - **Status filter** (`Tabs`): All · Draft · Sent · Partially paid ·
    Overdue · Paid · Void. Each tab carries a count.
  - **Further filters:** customer and date range.
  - **`Table` columns:** Number, Customer, Issue date, Due date (relative,
    e.g. "in 5 days" or "12 days overdue"), Status, Amount due.
  - **Sorting:** by due date or newest.
- **Components:** `Tabs`, `Table`, `InvoiceStatusBadge`, `Money`, `Button`,
  `Popover` + `Calendar` (date range), `Combobox` (customer), `DropdownMenu`
  (row: View, Duplicate (post), Copy payment link, Void).
- **Empty:**
  - With no invoices: "Create your first invoice. Clients can pay you in USDC
    within minutes." with **New invoice** and **Ask Invoice Agent**.
  - When a filter matches nothing: "No overdue invoices. Nice."
- **Loading:** table skeleton; tab counts show `–`.
- **Error:** standard.
- **Mobile:** status tabs scroll horizontally; filters move into a `Sheet`;
  rows show number and customer, then status and amount.

### New / edit invoice `/invoices/new`, `/invoices/[id]/edit`

- **Purpose:** create a correct invoice quickly (PRD 3.1).
- **Layout:**
  - **Left (form):**
    1. Customer combobox (with inline create).
    2. Currency `Select` (defaults from the customer, else the business).
    3. Issue and due dates (due date shortcuts: 7 / 14 / 30 days).
    4. Line items as editable rows: description, quantity, unit price,
       tax %, line total, remove.
    5. **+ Add line**.
    6. Discount, notes and terms (collapsed under "More options").
  - **Right (sticky summary card):** subtotal, discount, tax, **Total**, and
    a live preview thumbnail.
  - **Footer actions:** Save draft · Review & send.
- **Components:** `Field`, `Input`, `Select`, `Combobox`,
  `Popover`/`Calendar`, `Textarea`, `Table` (line items), `Card`, `Money`,
  `Button`, `Dialog` (review and send).
- **Empty:** a new invoice starts with one blank line. "Describe it to the
  Invoice Agent instead" is a link at the top.
- **Loading:** saving disables actions and shows "Saving…". Totals show a
  subtle skeleton while recalculating (debounced 300 ms).
- **Error:** field errors inline. Total calculation fails → "Couldn't
  calculate totals. Check line items." Editing a sent invoice → redirected to
  the detail page with "Sent invoices can't be edited. Void and reissue
  instead."
- **Agent drafts** show a banner: "Drafted by the Invoice Agent. Check the
  highlighted fields." Uncertain fields get a subtle indigo outline and a
  tooltip explaining why.
- **Mobile:** single column. Line items become stacked cards. The total and
  primary action stay in a sticky bottom bar ("Total 2,400.00 USD · Review").

### Invoice detail `/invoices/[id]`

- **Purpose:** see the status, share the payment link, act on the invoice
  (PRD 3.2–3.4).
- **Layout:**
  - **Header:** INV-0042, `InvoiceStatusBadge`, customer, Amount due, and
    actions. Draft: Edit, Send. Sent: Copy payment link, Resend, Download PDF.
    The `DropdownMenu` adds Void (admin/owner).
  - **Main:** the invoice rendered as the customer sees it.
  - **Side panel:**
    - **Payment:** amount paid and due, payment link (copy), payment
      reference.
    - **Activity:** a timeline of created, sent, viewed (post), payments
      with "View transaction" links, reminders, and void.
- **Components:** `Card`, `InvoiceStatusBadge`, `Money`, `Button`,
  `DropdownMenu`, `Dialog` (void with reason, resend), `Tooltip`, `Separator`.
- **Empty:** a draft's activity says "Not sent yet."
- **Loading:** document and panel skeletons.
- **Error:** standard. A missing PDF shows "PDF is being prepared…" and polls.
- **Mobile:**
  - Actions move to a bottom bar: primary action plus a "More" sheet.
  - The panel moves below the document as collapsible sections.
  - The document is scaled to fit the width, with pinch-zoom allowed.

### Payment page (payer) `/pay/[publicLinkId]`

- **Purpose:** let a client abroad pay correctly in under a minute (PRD 3.3).
- **Layout:**
  - **Header:** a narrow, centered column (max 560 px) with the business
    logo and name.
  - **Invoice summary card:** number, line items (collapsible past 5 lines),
    **Amount due** in large tabular numbers, and the due date.
  - **"How to pay" `Tabs`:** Pay with wallet (button + QR) · Pay manually
    (address, amount, reference, each with a copy button).
  - **Footer:** a "What is USDC?" explainer (collapsible), then "Powered by
    StellarOS".
- **Components:** `Card`, `Tabs`, `Button`, `QRCode`, `Tooltip` ("Copied"),
  `Alert` (reference warning), `Money`.
- **States:**
  - **Already paid:** "Paid on 6 Dec 2026. Thank you." The payment section
    is hidden.
  - **Void:** "This invoice is no longer payable. Contact Adaeze Studio."
  - **Loading:** card skeleton.
  - **Error:** "We couldn't load this invoice. Check the link or try again."
  - **Waiting:** "Waiting for payment…" in a polite live region.
- **Mobile:**
  - Designed mobile-first.
  - "Open in wallet" is the primary action on mobile (deep link), and the QR
    code is secondary.
  - Every copy target is at least 44 px tall.

### Payments `/payments` (owner, admin)

- **Purpose:** see incoming USDC and resolve unmatched payments (PRD 4.1–4.2).
- **Layout:**
  - **`Tabs`:** All · Unmatched (with count) · Overpaid.
  - **`Table` columns:** Received (time), From (shortened address with
    copy), Amount, Invoice (link, or "Unmatched"), Status, Transaction (link
    to the explorer).
  - **Unmatched rows:** show an **Assign** button, which opens a `Sheet`
    with suggested invoices (reasons: "Exact amount", "Paid you before"), a
    search for other invoices, and a side-by-side confirmation.
- **Components:** `Tabs`, `Table`, `Badge`, `Money`, `Sheet`, `Button`, `Tooltip`.
- **Empty:**
  - With no payments: "No payments yet. When clients pay an invoice, it
    shows up here within seconds."
  - Unmatched tab: "All payments are matched."
- **Loading:** table skeleton.
- **Error:** standard.
- **Mobile:** list rows (amount and time / invoice or "Unmatched"); Assign
  opens a full-screen sheet.

### Wallet `/wallet` and `/wallet/withdraw` (owner, admin; withdraw: owner)

- **Purpose:** see the USDC balance and activity, and move money out
  safely (PRD 4.2–4.3).
- **Layout:**
  - **Balance `Card`:** "USDC balance" with the amount, "Updated 2 min ago"
    plus a refresh button, and **Withdraw** (owner only).
  - **Wallet details:** wallet address with copy, and a "What's this?"
    tooltip.
  - **Activity `Table`:** Date, Type (Payment received / Withdrawal), Amount
    (+/−), Status, linked invoice, and a "View on Stellar explorer" link.
- **Withdraw flow** (one full-page step each):
  1. **Amount**, with a "Max" button and the balance shown.
  2. **To:** a saved payout address (`Select`) or "Add address", which links
     to `/settings/payouts`. A new address is usable after the cool-off,
     shown as "Available tomorrow at 10:42".
  3. **Review:** the exact amount, the destination address in full, a
     network fee line ("Paid by StellarOS"), and the warning "Withdrawals
     can't be reversed."
  4. **Confirm**, which re-authenticates if needed, then shows the status:
     Submitted → Completed, with the transaction link.
- **Components:** `Card`, `Money`, `Table`, `Button`, `Select`, `Field`,
  `Alert` (irreversible warning), `Dialog` (re-auth), `Tooltip`.
- **Empty:** "No activity yet. Payments from clients will appear here."
- **Provisioning:** "Your wallet is still being set up…"
- **Loading:** balance shows a skeleton. A stale balance shows "Last
  updated 3 h ago · Refresh".
- **Error:**
  - Balance unavailable: "Can't reach the network right now. Showing the
    last known balance." with the stale time.
  - Withdrawal fails: "Withdrawal failed. Your USDC is still in your wallet."
    plus the reason.
- **Mobile:** the balance card is full width at the top with Withdraw as a
  full-width button. Activity shows as list rows. Withdraw steps are full
  screen with a sticky Continue.

### Approvals `/approvals`

- **Purpose:** one inbox for everything waiting on a human (flow 3.3).
- **Layout:** `Tabs`: Pending (count) · Recent decisions. One `Card` per
  approval:
  - action title and the agent or person who prepared it;
  - the exact preview, rendered for the action type (email, invoice,
    withdrawal);
  - reason, expiry, and a link to the run;
  - **Approve**, **Edit first** and **Reject**.

  Cards that need a higher role show "Waiting for an owner" and no buttons.

- **Components:** `Card`, `Tabs`, `Button`, `Badge`, `Dialog` (reject reason,
  re-auth), `Tooltip`, `Separator`.
- **Empty:** "Nothing needs your approval. The Invoice Agent will ask here
  before sending anything."
- **Loading:** two card skeletons.
- **Error:** standard. Expired card → "Expired. Ask the agent to prepare
  it again." Out of date → see flow 3.3, step 7.
- **Mobile:** full-width cards; Approve and Reject as a sticky bottom pair
  per expanded card.

### Invoice Agent `/agent` and `/agent/runs/[id]` (also as a `Sheet` from any page)

- **Purpose:** describe work in plain language; review what the agent did
  (PRD F6).
- **Layout:**
  - **Composer:** a `Textarea` with example prompts as chips ("Invoice Acme
    $2,400 for March…", "Remind overdue clients") and a send button.
  - **Conversation:** your message; the agent's progress as quiet steps
    ("Looking up Acme…", "Calculating totals…"); and results as cards
    ("Draft INV-0043 · 2,400.00 USD · Open draft").
  - **Questions** appear as choice buttons ("Which Acme? Acme Ltd (UK) ·
    Acme Corp (US)").
  - **History list** on the left (desktop): runs with status and date.
  - **Run detail:** the full transcript, approvals and outcome.
- **Components:** `Textarea`, `Button`, `Card`, `Badge`, `ScrollArea`,
  `Sheet`, `Skeleton`, `Tooltip`.
- **Empty:** "Tell the Invoice Agent what to bill, and it'll prepare a draft
  for you to check. It never sends anything without your approval." plus 3
  example prompts.
- **Loading:** a typing indicator; steps appear as they are stored.
- **Error:**
  - Run failed: "The agent couldn't finish this. Nothing was sent or
    changed." with **Try again** and the reference.
  - Budget reached: "You've reached today's assistant limit. It resets at
    midnight (Lagos time)."
- **Mobile:** full-screen chat with the composer pinned above the keyboard.
  History sits behind a "History" button.

### Notifications `/notifications`

- **Purpose:** the history of what happened.
- **Layout:** a list grouped by day; each item has an icon, title, one-line
  body, time, and an unread dot. The header has **Mark all as read**. Clicking
  an item marks it read and navigates to it.
- **Components:** `Card`/list, `Button`, `Badge`, `Separator`.
- **Empty:** "You're all caught up."
- **Loading:** list skeleton.
- **Error:** standard.
- **Mobile:** full-width list.

### Settings `/settings/*`

- **Purpose:** profile, business, invoices, team, payouts and verification.
- **Layout:** a secondary nav on the left (desktop) or a list (mobile), with
  forms in `Card` sections. Each section has its own **Save** (enabled only
  when changed). Destructive actions sit in a separate "Danger zone" card
  (post-MVP).

| Section      | Content                                                                                                                                                   | Roles                          |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Profile      | Name, email (read-only), sign-in methods, theme                                                                                                           | All                            |
| Business     | Name, legal name, address, tax ID, logo upload, country, timezone, default currency                                                                       | A                              |
| Invoices     | Number prefix, default due days, footer note; preview of a sample number "INV-0043"                                                                       | A                              |
| Team         | Members table (role `Select` for owner; remove), pending invitations (resend, revoke), **Invite** `Dialog`                                                | A (admins manage members only) |
| Payouts      | Saved payout addresses (label, address, "Available from"), **Add address** with re-auth                                                                   | O                              |
| Verification | Identity verification status (Not started / Pending / Verified / Rejected) with **Start verification**; explains why: "Required before you can withdraw." | O                              |

- **Components:** `Card`, `Field`, `Input`, `Select`, `Switch`, `Table`,
  `Dialog`, `Button`, `Badge`, `Avatar`, `Alert`.
- **Empty:** Team → "It's just you. Invite an accountant or teammate."
  Payouts → "No payout addresses yet. Add the wallet you'll withdraw to."
- **Loading:** form skeletons.
- **Error:** inline per section, so the rest stays usable. Save conflicts →
  "Someone else changed this. Reload to see their changes."
- **Mobile:** the section list is the first screen; each section is its own
  screen with a back button; save sits in a sticky bottom bar.

---

## 5. Accessibility (WCAG 2.2 AA, required for every page)

**Keyboard**

- Everything works by keyboard in a logical order. No keyboard traps; Radix
  primitives (`Dialog`, `Sheet`, `DropdownMenu`, `Select`, `Tabs`) manage focus
  and arrow keys.
- A **skip link** ("Skip to content") is the first focusable element on every
  page.
- Shortcuts: ⌘K / Ctrl K opens the palette, `/` focuses search, `n i` new
  invoice, `?` lists the shortcuts. Shortcuts never fire while typing in an
  input, and can be turned off in Profile.
- Dialogs return focus to their trigger on close. Escape always closes the
  top-most layer.
- Tables: row actions are reachable by keyboard; rows that are links use a
  real link in the first cell, not a clickable `<tr>`.

**Focus**

- A visible focus ring on every interactive element: `ring-ring/50` with 3 px
  width (the design-system default). It is never removed without a
  replacement, and is visible in both themes.
- Focus moves to the first invalid field on submit, to the page heading
  after navigation, and to the result card when an agent run finishes.

**Contrast and color**

- Text contrast ≥ 4.5:1 (≥ 3:1 for large text and UI boundaries) in **both
  themes**. The current tokens are measured and pass; the ratios are in
  [design-system.md → Contrast](design-system.md#contrast). Re-measure
  whenever a color token changes.
- Never rely on color alone. Statuses always include text (Badge labels),
  overdue amounts also say "overdue", and charts (post-MVP) use patterns or
  labels in addition to `chart-*` colors.

**Semantics and announcements**

- One `h1` per page; headings in order; landmarks (`header`, `nav`, `main`).
- Form fields have visible labels (`FieldLabel`); errors are linked with
  `aria-describedby` and announced (`role="alert"` via `FieldError`).
- Live updates use polite live regions: payment status on `/pay`, invoices
  flipping to Paid, agent progress and toasts (Sonner announces).
- Money is read naturally ("2,400 US dollars"). Shortened addresses carry the
  full address in `aria-label` and offer a copy button.
- Icons-only buttons have `aria-label` ("Change theme", "More actions").

**Motion, zoom and touch**

- Respect `prefers-reduced-motion`: no sliding sheets or animated counters,
  only fades.
- Layouts work at 200% zoom and 320 px width without horizontal page scroll.
- Touch targets are at least 44 × 44 px on mobile (WCAG 2.5.8 minimum is
  24 px; we go larger).
- `lang` is set per locale. Dates and numbers are formatted with the business
  locale (`en-NG` by default for Nigerian businesses).

---

## 6. Microcopy

### Voice

- **Plain, calm, specific.** Write like a helpful accountant, not a crypto
  app. Short sentences; sentence case for everything (buttons, titles, menus).
- **Say what happened and what to do next.** "We couldn't send the invoice.
  Check the customer's email address and try again." Never "Error 500" or
  "Something went wrong" alone.
- **No blame, no hype.** No exclamation marks in errors. No "Oops!". No
  "revolutionary", "web3" or "to the moon".
- **Buttons say the action:** "Send invoice", "Approve and send",
  "Withdraw 1,000.00 USDC", not "Submit", "OK" or "Yes".
- **Confirmations name the object:** "Void INV-0042?", not "Are you sure?".
- **Money always carries its currency** and the right decimals:
  "$2,400.00", "2,400.00 USDC". Use the same formatting everywhere
  (`formatMoney`).
- **Dates** are unambiguous: "21 Dec 2026", plus relative time where useful
  ("in 5 days", "12 days overdue"), in the business's timezone.

### Crypto terms: what users see

| Technical term                      | Say in the UI                                                          | Explain (tooltip or help)                                                                |
| ----------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Stellar account                     | **USDC wallet**                                                        | "Your business's wallet for receiving and holding USDC."                                 |
| Public key / G-address              | **Wallet address**                                                     | "Like an account number: safe to share with people who pay you."                         |
| USDC                                | **USDC** (first use: "USDC, a digital US dollar")                      | "A digital dollar. 1 USDC is designed to always equal 1 US dollar."                      |
| Memo                                | **Payment reference**                                                  | "Lets us match the payment to this invoice automatically."                               |
| Trustline                           | _(never shown)_                                                        | Onboarding says "Setting up your wallet to receive USDC."                                |
| XLM, base reserve, fees             | _(never shown)_                                                        | Fees we sponsor appear as "Network fee: paid by StellarOS."                              |
| Transaction hash                    | **Transaction ID** + "View on Stellar explorer"                        | "A public receipt for this payment."                                                     |
| Testnet                             | **Test mode**                                                          | "Payments use test USDC with no real value."                                             |
| Custodial wallet                    | **Wallet managed by StellarOS**                                        | "We keep your wallet secure. Only owners can send money out, and only after confirming." |
| Sign / submit transaction           | **Approve**, **Confirm withdrawal**                                    |                                                                                          |
| Freighter / connected wallet (post) | **Connect your own wallet**                                            | "Use a wallet you control, like Freighter."                                              |
| Stellar network                     | **Stellar** (only where unavoidable, e.g. "Pay with a Stellar wallet") | "The payment network USDC moves on."                                                     |

The words **blockchain, crypto, token, gas, seed phrase, private key and
on-chain** don't appear in the product UI. They may appear in help articles
that explain how things work.

### Agent copy

- The agent is "the **Invoice Agent**", never "AI magic" or a person's name.
- Always state what the agent did and did not do: "Drafted INV-0043. Nothing
  has been sent."
- Approval requests start with the effect: "Send INV-0042 to
  ap@acme.example," not "The agent wants to…".
- When unsure, the agent asks; the UI shows its question verbatim, with
  choices as buttons.

### Reusable strings

| Situation           | Copy                                                                              |
| ------------------- | --------------------------------------------------------------------------------- |
| Generic load error  | "We couldn't load this. **Try again**. (Reference: {requestId})"                  |
| Permission          | "Only owners and admins can see payments. Ask an owner if you need access."       |
| Irreversible action | "Withdrawals can't be reversed. Check the address before you confirm."            |
| Partial payment     | "Received {paid} of {total}. {due} still due."                                    |
| Unmatched payment   | "We received {amount} without a payment reference. Choose the invoice it's for."  |
| Re-auth             | "For your security, confirm it's you to continue."                                |
| Copy success        | "Copied" (tooltip, 2 s)                                                           |
| Agent limit         | "You've reached today's Invoice Agent limit. It resets at midnight ({timezone})." |
