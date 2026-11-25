# San Pablo City CDRRMO — ePCR

Emergency Patient Care Report digitization system for the San Pablo City CDRRMO.
React + Vite front end on a **Supabase** back end (Auth, Postgres with Row Level Security, Storage, Edge Functions).

## Architecture

| Concern | Where it lives |
| --- | --- |
| Sign-in, sessions, password reset | Supabase Auth (email + password; sign-ups should be disabled, admins provision accounts) |
| Roles and access control | `public.profiles` + RLS. Responders see only their records; administrators see all |
| Record id (`SP-YYYY-N`), control number, owner, timestamps | Assigned by Postgres triggers — the client cannot set them |
| Status rules (Draft → Submitted → Archived, archived is read-only) | Postgres triggers |
| Audit log | Postgres triggers + Edge Functions (`public.audit_events`, readable by administrators only) |
| Photos | Private Storage bucket `epcr-photos`, shown through short-lived signed URLs |
| Account management (create / deactivate / remove / reset password) | Edge Function `admin-users` (service-role key never reaches the browser) |
| AI narrative drafts | Edge Function `generate-narrative` (Gemini; only aggregate statistics are sent, never patient data) |
| Report statistics | RPC `public.report_stats(period)` |

## Local development

```bash
npm install --legacy-peer-deps
cp .env.example .env.local   # set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev                  # http://localhost:3000
```

Other scripts: `npm run build`, `npm run lint` (type check).

## Supabase setup (new project)

1. Apply `supabase/migrations/*.sql` in order (SQL editor or `supabase db push`).
2. Deploy the functions in `supabase/functions/` (`supabase functions deploy admin-users generate-narrative`).
3. Set the Gemini key as a **secret** (never in the repo or the browser):
   `supabase secrets set GEMINI_API_KEY=...` — without it narratives fall back to a template summary.
4. Auth → Providers → Email: disable **Allow new users to sign up**. Add your site URL under Auth → URL Configuration so password-reset links return to the app.
5. Create the first administrator. Self-registered users are always `Inactive` / `User`, so promote one account:
   - Auth → Users → *Add user* (email + password, auto-confirm), then in the SQL editor:
   ```sql
   update public.profiles
      set role = 'Administrator', status = 'Active', must_change_password = false
    where email = 'you@example.gov.ph';
   ```
   After that, administrators create all other accounts from **Accounts & Access Control** in the app.

## Tests

- `src/utils/epcr.test.ts` — unit tests for the record utilities.
- `supabase/tests/rls_smoke_test.sql` — security model assertions (RLS, triggers, audit). Runs in a transaction and rolls back; passing ends with `ALL TESTS PASSED (rolled back)`. See the note in the file about the control-number sequence.

## Security notes

- The publishable key in `.env.local` is safe in the browser; RLS enforces access.
- Never commit `.env*` files with real secrets or the Supabase service-role key.
- Patient records are sensitive personal data (Data Privacy Act of 2012): restrict dashboard access, enable MFA on the Supabase account, and consider Point-in-Time Recovery backups.
