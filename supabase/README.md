> hx generated 261102-194000-001 current — Barthes public reader and private web workspace database

The existing `barthes` Supabase project is `zqiwvslkjggofcosbvpj`, in organization `authentic`. The initial migrations hold public reader configuration and URL mappings. The web workspace migration adds private unpublished drafts and publication leases. Markdown and Are.na remain published content sources; reader exploration state remains local.

The checked-in migration versions match the versions assigned by the Supabase migration tool. The initial two migrations and `20261103001343_web_workspace.sql` were applied to this existing project. `verification.json` retains the initial public-reader verification. Web access/CAS/lease checks in `tests/web_workspace_access.sql` also passed with all fixtures rolled back.

- `owners` is operator-only attribution metadata. Its lack of a SELECT policy is intentional; the Supabase advisor reports this as an informational notice.
- `sites`, `site_sources`, `pages`, and `page_aliases` expose only rows in the explicitly public hierarchy. Client roles have SELECT only, with RLS enabled.
- Page mappings are optional overrides. New public Are.na blocks can use their stable block IDs without requiring runtime database writes.
- `web_workspaces` stores private account drafts and a revision counter. `web_publication_locks` serializes publication attempts for the same account. Both tables and their RPCs are inaccessible to anonymous and authenticated Supabase client roles.
- The `barthes-workspace` edge function verifies the supplied Are.na token at `/me` before deriving the account identity and using its server-only database credential. No Are.na token is stored in these tables. See [the web guide](../docs/web-app.md) for deployment and authentication details.

Apply migrations in filename order through an operator connection. Do not run them again against a database where their recorded versions are already applied. Future changes belong in a new migration. The application reads using `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; neither value belongs in this directory.

Run `tests/public_reader_access.sql` through the operator SQL connection after applying the migrations. It creates temporary-in-transaction private fixtures, checks both client roles, and rolls back all fixtures. Its checks accept only PostgreSQL `insufficient_privilege` as proof of a denied write, so a foreign-key or uniqueness failure cannot produce a false pass. The final result is `access_test: passed` only after all assertions succeed. This script assumes the initial two-site seed; update expected counts deliberately when the public catalog changes.

Run the deterministic TypeScript tests with `node --import tsx --test tests/database/*.test.ts` from the repository root. Application runtime verification remains a separate check: a successful operator SQL test alone does not establish Vercel-to-Supabase connectivity.
