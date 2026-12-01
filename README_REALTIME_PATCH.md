# Supabase Realtime patch

This patch is for the Vite + React + Supabase version of the San Pablo City DRRMO EPCR project.

## Files
- `src/services/realtimeService.ts` — subscribes to Supabase Postgres Changes.
- `src/App.tsx` — installs the subscription after login, reloads data through existing RLS-protected API functions, refreshes analytics, and displays remote-change/reconnect toasts.
- `supabase/migrations/20261201000000_enable_epcr_realtime.sql` — idempotently ensures `records`, `profiles`, and `audit_events` are in `supabase_realtime`.

## Apply
1. Back up your current project.
2. Copy these paths into the same paths in your project. Replace `src/App.tsx` with the included version.
3. The SQL migration is optional if you already enabled all three tables manually. It is safe to run again.
4. Keep your existing `.env.local` unchanged. It must contain `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
5. Run `npm install`, `npm run lint`, and `npm run build`.

## Test
1. Sign in on two separate browsers/devices with authorized accounts.
2. Create, edit, submit, archive, and restore a record on one device.
3. Verify the other device refreshes the records/dashboard without a page reload.
4. Sign in as an administrator on two devices and test user account updates.
5. Disconnect one device from the internet, make a change from the other device, then reconnect. The disconnected device should reload current authorized data.

## Security behavior
The Realtime payload is treated only as a change signal. The app reloads rows through the existing Supabase API, so Postgres RLS remains responsible for deciding which records the user can read. Do not disable RLS or broadcast patient record contents through a custom public channel.
