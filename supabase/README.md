# AEGIS shared queue

This installation supports one team per Supabase project. All approved members can read and export every shared ticket. Use separate projects for unrelated groups. No payment permissions are granted.

1. In Supabase SQL Editor, run the entire [setup script](setup.sql). It creates two tables with row-level security and a restricted write function. Running it again preserves existing rows.
2. In Authentication → Users, create an email/password user for yourself with a unique password. Copy the user UID. Your Supabase dashboard credentials are separate.
3. In Table Editor → aegis_members → Insert row, set user_id to that UID and role to supervisor. Save. Only add accounts you trust. Use agent for staff who can edit unresolved tickets or viewer for read-only access. Supervisors can resolve and reopen tickets. Manage access by editing or removing rows in this table as the project owner. Account registration alone grants no ticket access. For a dedicated project, disable public signups in Auth after provisioning users.
4. Sign in from the dashboard sidebar. Create a test ticket and sign in from a second browser to verify sync. Visible tabs listen for change signals and poll every 30 seconds as a fallback. On conflicting saves, copy the note and reopen the latest version. Check the queue before retrying an interrupted save.

The public URL and publishable key in web/backend.js are intended for browser use. Never substitute a private key. Sign-in exchanges credentials directly with Supabase. On trusted devices, the default Keep me signed in option stores the Supabase access and rotating refresh tokens, user ID, session ID, expiry and role in local storage. On shared computers uncheck it for tab storage and explicitly sign out when finished. Scripts running on this origin can read browser storage. Never host untrusted scripts here. The visible queue checks the token on its 30-second poll, on return to the tab and before saving. Rejected refreshes prompt for sign-in or an explicit switch to local. Unsaved edits can be lost if a session is revoked or signed out in another tab. Access tokens can remain valid until expiry after logout. Removing membership immediately prevents further database access.

Browser records and refund checks remain local. Switching modes does not migrate or overwrite them. Team membership is enforced by PostgreSQL. The owner field is a label, not a permission boundary.

Run tests/team.mjs using Node with @electric-sql/pglite installed to test the SQL against an isolated database. tests/team_ui.py uses mocked Supabase responses and Playwright to exercise the interface.

### Customer support

Run portal.sql after setup.sql. Enable email and password signup with email confirmation. In Authentication → URL Configuration, allow the exact HTTPS URL of /support.html for confirmation redirects. When the redirect is unavailable, customers can return to the portal manually after confirming. Configure a production mail provider before opening public registrations. Supabase's built-in mailer can restrict recipients and volume. Existing confirmed Auth accounts outside aegis_members can also sign in.

Customer accounts never need a team role. The portal uses a separate tab session. It lists the signed-in customer's own submissions, original subjects and order references, current stages, activity times and message senders. Order references are unverified. Verify identity and ownership separately before disclosing order data. The portal does not connect customers to preexisting tickets by reference.

Members open a portal ticket and choose Customer messages. Viewers can read. Agents and supervisors can send public replies. Internal comments remain in the team timeline. Resolved threads are read-only. Replies stay in the portal with no outbound message delivery. Lists refresh every 30 seconds and visible conversations every 15 seconds. New requests have normal priority and a 24-hour deadline. Per customer limits are ten tickets per hour and twelve messages per minute including initial messages.

Run tests/portal.mjs with PGlite installed from the repository root for isolated SQL tests. Run python tests/portal.py against the web server URL for browser tests using synthetic HTTP responses.

### Team administration and shared reviews

Apply team_tools.sql once after setup.sql. Keep aegis_private outside the exposed API schemas. The public invoker function calls a private function that checks auth.sessions and reads current membership for every operation. The first supervisor is still set up manually. No service key is used in the browser.

Open Team → Manage team as a supervisor. Create a viewer or agent code, then share it privately. No email is sent. The recipient registers at /support.html if needed, confirms their email and enters the single-use code during Team sign-in. The code is bound to that email and expires after 48 hours. Reissuing or canceling invalidates it. Supervisors may promote other members or remove their team access. Self-edits are blocked. The panel displays the last 40 access changes. Access logs include member emails, so restrict supervisor access to trusted staff.

Signed-in agents and supervisors can save manual assessments. Only supervisors can record approval. Viewers can read the history. The database computes the outcome from submitted facts in paise. These facts, including the per-request threshold and method, are staff reports. The review is separate from payment verification, approval enforcement in a gateway and settlement. Existing local history stays separate. The team history is append-only through the app, including when a user rechecks a prior review.

Run node tests/team_tools.mjs with PGlite installed for isolated database checks. Run python tests/team_tools.py with the web URL as an argument for two browser sessions using simulated service responses.

### Payment simulator

Run payment_test.sql once after setup.sql. Keep aegis_test out of exposed API schemas. The team RPC checks current membership and session validity. The separate checkout RPC takes a one-use capability from the QR fragment and allows only amount preview and simulated success or failure. It never returns order references or staff data. Test transaction history persists separately from reviews and tickets.

Use node tests/payment_test.mjs with PGlite installed for authorization and state transition checks. Run python tests/payments.py with the web URL as an argument and Playwright, Pillow and zxing-cpp installed to decode a generated QR and exercise the multi-browser flow with mocked Supabase responses.

### Shopify

The shopify-order Edge Function supports one merchant store per AEGIS workspace. Use an existing Shopify store. AEGIS does not provision a subscription.

1. In the [Shopify Dev Dashboard](https://dev.shopify.com/dashboard), create an app for your own organization. Request only read_orders, release the version and install it on the target store. The store and app must qualify for the [client credentials grant](https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/client-credentials-grant). Shopify normally limits order reads to the past 60 days. Older orders require separate approval.
2. In [Supabase Edge Function secrets](https://supabase.com/dashboard/project/wyydljfqkmpbhohktkbk/functions/secrets), save SHOPIFY_STORE_DOMAIN (example-store.myshopify.com, without https or a path), SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET. Keep credentials out of Git, Vercel frontend variables, screenshots and chat. The server exchanges the pair for a short-lived token. For an existing approved integration supplying its own Admin API access token, use SHOPIFY_ADMIN_TOKEN instead of the pair and maintain its rotation separately.
3. Sign in as an agent or supervisor and open Refund review. Enter an exact recent order number without #. Check the displayed INR amounts against Shopify before copying them. When the store is unavailable, existing manual and CSV entry remain separate.

The deployed function does its own JWT validation through Supabase Auth /user and requires the caller's matching agent or supervisor membership under RLS. For a fresh project deploy with supabase functions deploy shopify-order --no-verify-jwt from the repository root. Never remove the handler's authentication checks. The function uses the platform-provided SUPABASE_URL and SUPABASE_ANON_KEY. It requests only order name, payment and fulfillment states, cancellation, test flag and shop currency totals via Admin GraphQL 2026-04. It does not request names, addresses or customer email. It excludes TEST- references and ambiguous results. Development shops identified by Shopify’s partnerDevelopment flag return a read-only preview in the original shop currency, with no fillable amounts. Live shops exclude test orders and non-INR totals. The optional client credentials exchange is limited to a configured myshopify.com host. No browser input selects a host.

Run node tests/shopify.mjs on Node 24 and python tests/insights.py with the site URL for mocked server and browser coverage.

### Shopify order access troubleshooting

An empty store cannot confirm access to individual orders. Use Check Shopify after creating a test order. If the installed app lacks order scope, release a version with `read_orders` and approve the update. If Shopify blocks access despite the scope, check **Settings → Access requests → Protected customer data → Manage** in the Dev Dashboard. Select basic customer data for order lookup only. AEGIS does not request names, addresses, emails or phone numbers. Follow [Shopify's development store instructions](https://shopify.dev/docs/apps/launch/protected-customer-data) and retry the same order. Development results are previews only.

### Shopify sandbox refunds

Apply shopify_sandbox.sql once, then deploy shopify-order with index.ts, lookup.ts and sandbox.ts. Keep SUPABASE_SERVICE_ROLE_KEY in the Edge runtime only. The journal uses server-only grants and RLS. Development store checkout must use the test gateway. For submission, add write_orders **only on the development app**, release the version and accept the permission update on the development store. Keep live app installations read-only.

In Refund review, enter the test order number, choose **Open test refund**, and request an amount within the displayed balance. Agents and supervisors can request. A supervisor may approve their own sandbox request or reject it. Approval sends a Shopify refundCreate mutation immediately, with notifications disabled and no restocking. The order must be a development-store test order with one successful INR Bogus Gateway sale or capture. If the payment changes, reject the stale request. The latest 30 requests show actor prefixes, times, outcomes and receipt IDs. The full journal is retained in Supabase.

If confirmation is delayed, refresh the dialog. AEGIS matches the refund note, parent transaction, test flag, amount and success status. An unresolved submission stays locked for manual reconciliation. Check Shopify before taking any further action. Do not resubmit an uncertain refund.

Tests use Node 24 (tests/sandbox.mjs), PGlite (tests/sandbox_db.mjs) and Playwright (python tests/shopify_ui.py SITE_URL). They do not submit Shopify refunds.

### Development order updates

Apply shopify_updates.sql once. Deploy shopify-events and shopify-order with gateway JWT verification disabled for these two endpoints only. The receiver authenticates raw request bytes using Shopify HMAC-SHA256. The order function requires Supabase Auth and active team membership. Both use the existing server-side secrets.

In Refund review, a signed-in supervisor can select **Check Shopify → Enable development order updates**. Confirm to register ORDERS_UPDATED with the fixed project callback and only the id and updated_at fields. The receiver stores a random revision, discards the body and never initiates a payment. An open order view compares revisions every 15 seconds while visible. Changes trigger a fresh lookup and invalidate the last assessment. Manual amounts still need confirmation. Use Refresh if delivery is delayed. To verify activation, update a test order and check the signal and the payment display. The deployed receiver has been tested with simulated signatures. Live merchant registration and delivery remain separate steps.
