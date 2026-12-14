# AEGIS shared queue

This installation supports one team per Supabase project. All approved members can read and export every shared ticket. Use separate projects for unrelated groups. No payment permissions are granted.

1. In Supabase SQL Editor, run the entire [setup script](setup.sql). It creates two tables with row-level security and a restricted write function. Running it again preserves existing rows.
2. In Authentication → Users, create an email/password user for yourself with a unique password. Copy the user UID. Your Supabase dashboard credentials are separate.
3. In Table Editor → aegis_members → Insert row, set user_id to that UID and role to supervisor. Save. Only add accounts you trust. Use agent for staff who can edit unresolved tickets or viewer for read-only access. Supervisors can resolve and reopen tickets. Manage access by editing or removing rows in this table as the project owner. Account registration alone grants no ticket access. For a dedicated project, disable public signups in Auth after provisioning users.
4. Sign in from the dashboard sidebar. Create a test ticket and sign in from a second browser to verify sync. Visible tabs listen for change signals and poll every 30 seconds as a fallback. On conflicting saves, copy the note and reopen the latest version. Check the queue before retrying an interrupted save.

The public URL and publishable key in web/team.js are intended for browser use. Never substitute a private key. Sign-in exchanges credentials directly with Supabase. Only a short-lived access token and role are kept in session storage. Sign out on shared devices. Session expiry returns to local mode and discards unsaved work. Access tokens can remain valid until expiry after logout. Removing membership immediately prevents further database access.

Browser records and refund checks remain local. Switching modes does not migrate or overwrite them. Team membership is enforced by PostgreSQL. The owner field is a label, not a permission boundary.

Run tests/team.mjs using Node with @electric-sql/pglite installed to test the SQL against an isolated database. tests/team_ui.py uses mocked Supabase responses and Playwright to exercise the interface.
