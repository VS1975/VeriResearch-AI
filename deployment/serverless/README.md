# Serverless deployment preparation

This is an incremental, opt-in persistence change, not a working public AI deployment.

- The local JSON report store remains the default if both Supabase variables are unset.
- To use the Supabase store, apply `reports.sql` to a dedicated Free project. Keep its Data API enabled for the public schema; RLS is enabled, and anon/authenticated roles have no table access. No public policies are needed: only the server-side service role can access reports.
- In the **backend** Vercel dashboard, set `SUPABASE_URL` to the HTTPS project origin and `SUPABASE_SECRET_KEY` to a server-only `sb_secret_` key. Never use a NEXT_PUBLIC variable or commit credentials.
- Enable this only on a reviewed, authenticated backend. The inherited application still needs access control, quotas, input restrictions, and private durable document/output storage before public AI use. The default local filesystem implementation is not suitable for Vercel functions.
- Three targeted adapter unit tests passed in cloud Python with mocked HTTP; database RLS and permissions were checked separately. No end-to-end research or storage integration has been verified.

The upstream architecture, report CRUD API, and license remain intact.
