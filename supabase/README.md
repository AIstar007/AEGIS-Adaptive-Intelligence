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
