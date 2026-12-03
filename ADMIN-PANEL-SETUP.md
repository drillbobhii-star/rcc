# RCC Control Center setup

## Security model
- `admin.html` checks the active Supabase session before rendering. It redirects to `/index.html` unless the authenticated email matches `drillbobhii@gmail.com`.
- Every data read or mutation is handled by `functions/api/admin-dashboard.ts`. That function independently validates the bearer JWT with Supabase Auth and checks the exact administrator email again.
- The Supabase `service_role` key is read only in the Pages Function. It is never included in HTML, browser JavaScript, or API responses.
- The browser receives only sanitized user/payment data required by this console.

## Cloudflare Pages environment variables
Configure these as encrypted/server-side Pages environment variables (not `VITE_*` or client-exposed values):

- `SUPABASE_URL` = Supabase project URL.
- `SUPABASE_ANON_KEY` = Supabase anon/publishable key; the browser also uses the public key already in `admin.html`.
- `SUPABASE_SERVICE_ROLE_KEY` = service role secret (server-side only).
- `GITHUB_PAT` = encrypted GitHub token limited to `drillbobhii-star/rcc` with **Actions: Read and write** and **Variables: Read and write**. The Admin uses it server-side to list workflow runs, dispatch the approved collector dispatcher, and read/update `RCC_COLLECTOR_SCHEDULE_JSON`; it is never sent to the browser.
- `RCC_VIP_API_URL` = full HTTPS Railway endpoint, including `/vip/grant`.
- `RCC_VIP_WEBHOOK_SECRET` = the shared secret expected by Railway's VIP grant endpoint.

The admin allowlist is deliberately fixed in `functions/api/admin-dashboard.ts` to `drillbobhii@gmail.com`; changing it requires a reviewed code change.

## Database migration
Apply `supabase/migrations/20261115000300_admin_profile_flags.sql` in Supabase SQL Editor or through the project's migration workflow. It adds `is_creator` and `has_banner` to `profiles`, defaulting to false. The VIP entitlement itself remains in `rcc_vip_memberships.is_vip`; the existing `profiles.is_supporter` mirror is synchronized when an administrator changes VIP state.

The panel reads account email from Supabase Auth (not from `profiles`), VIP from `rcc_vip_memberships`, and linked Discord IDs/profile data from `profiles`. Ko-fi entries are read from `rcc_kofi_events`.

## Features
- Users: global search by email, Auth user UUID, or Discord ID; switch VIP/creator/banner flags.
- Real payments: list recorded Ko-fi events, match by Auth user ID/email, approve eligible USD payments of at least USD 1.99, activate membership, and attempt direct Railway role assignment without Gemini.
- Discord: list linked accounts, retry the role for active VIP members, and clear the RCC profile's `discord_id` field.
- Statistics: registered users, active VIP memberships, Discord links, and USD revenue across the latest event rows returned by the dashboard.
- Manual refresh and silent 30-second polling.

## Important behavior
- The unlink button clears `profiles.discord_id`; it does not delete the Discord OAuth identity from Supabase Auth.
- If a buyer has no linked Discord account, payment approval still activates the web VIP and returns a status asking for Discord linking.
- If the user is not in the guild, Railway returns `NOT_IN_GUILD`; the page reports the condition instead of treating the web payment as failed.
- The revenue card is a sum of the latest event rows loaded by the dashboard, not an accounting reconciliation or subscription MRR report.

## Private support chat

Apply supabase/migrations/20261115000400_rcc_private_support_chat.sql after deploying the chat code. Then apply supabase/migrations/20261115000500_rcc_chat_presence_and_push.sql (the follow-up migration for installations that already applied 00400). The first migration:
- Adds profiles.is_banned (default false) and a database trigger that rejects browser-side attempts to change it; only server-side service_role can restrict/unrestrict accounts.
- Creates rcc_chat_conversations, rcc_chat_messages, and rcc_admin_private_notes.
- Enables RLS and removes browser-role table privileges. The Pages Function uses SUPABASE_SERVICE_ROLE_KEY after validating each caller's Supabase JWT.
- Keeps the legacy chat-files bucket private, but the current chat is text-only and no longer uploads or serves attachments.

For chat and admin API access, configure SUPABASE_URL, SUPABASE_ANON_KEY, and server-only SUPABASE_SERVICE_ROLE_KEY. Add the VAPID variables described below to enable native Web Push.

The admin chat is restricted to the exact allowlisted account drillbobhii@gmail.com on both the client and functions/api/chat.ts. Internal notes live in rcc_admin_private_notes, not profiles.bio, so they are never included in public profile reads.

The user-side widget is loaded on index.html. For authenticated, non-admin users it polls /api/chat every 4 seconds. The same endpoint powers the admin inbox. Restricting an account sets profiles.is_banned; the main page checks that status on load and during polling and overlays the page with the account-restriction message.

The current chat is text-only. Both user and admin interfaces have no file/photo upload controls, and the API accepts JSON messages only.

The admin inbox provides **Usuarios Activos** (presence within the last 90 seconds), **Chats Recientes** (ordered by latest message time), and a chat search by name/email. The creator can send an announcement to all enabled, non-banned conversations. Both sides show typing state; messages retain read receipts in read_at.

## Admin Web Push

The second migration adds last_user_seen_at and rcc_chat_push_subscriptions (it is idempotent and safe after the original chat migration). The admin page offers **Activar notificaciones**. Clicking it asks for browser permission, registers /sw.js, creates a Push API subscription and stores the endpoint/keys through the authenticated /api/chat function. The backend sends encrypted Web Push notifications to subscribed admin devices when a user sends a new message. Push alerts use a generic body so the private message contents are not shown on a device lock screen.

Generate one VAPID key pair and keep it stable (regenerating it invalidates existing device subscriptions):

```bash
npx web-push generate-vapid-keys --json
```

Add these Cloudflare Pages server-side variables:
- RCC_WEB_PUSH_PUBLIC_KEY = generated public key (normal variable).
- RCC_WEB_PUSH_PRIVATE_KEY = generated private key (encrypted Secret).
- RCC_WEB_PUSH_SUBJECT = mailto:drillbobhii@gmail.com (or a contact address you control).

For mobile Push, use a browser that supports the Push API and grant notification permission. On iPhone/iPad, install the site as a Home Screen web app on a supported iOS version before enabling Web Push; ordinary Safari tabs do not receive iOS Web Push.

## Collector monitor and manual runs

The **Recolectores** tab reads recent GitHub Actions runs for `bulk-import.yml`, `expand-static-catalog.yml`, and `import-configured-public-sources.yml`. It refreshes every 20 seconds and links to the actual workflow run. The **Ejecutar ahora** buttons dispatch only those allowlisted workflows on `main`; the configured-public-sources workflow is dispatched with `apply=true`, so accepted records can be committed after validation. The server independently checks the Supabase JWT and exact admin email before every status read or dispatch. Configure `GITHUB_PAT` as an encrypted Cloudflare Pages variable with Actions read/write access, then redeploy Pages. Without it, the monitor reports that it is not configured and does not pretend runs are available.

The monitor currently reports GitHub's real run state and timestamps. It deliberately does not fabricate page counts, source counts, or import totals; detailed per-step metrics require the workflows to emit and publish structured summaries in a later iteration.
