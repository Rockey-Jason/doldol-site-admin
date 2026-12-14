# AI Agent Instructions — Doldol Admin

Read this file and README.md before changing code. Follow the shared DORI Professional Development System proposed in https://github.com/Rockey-Jason/doldol-site/pull/75. The shared standard supplements this repository's rules; security and product-specific rules here take precedence.

## Product and data invariants
- Preserve existing admin workflows, Supabase table contracts, user identifiers, role/permission semantics, and deployed paths.
- Never place Supabase Service Role keys or other secrets in browser code, config files, commits, logs, or generated artifacts. Browser configuration may use only the intended public/anon key.
- Verify actual authorization on the server/database (including RLS) rather than trusting hidden UI controls.
- Do not run SQL migrations or mutate production data without explicit authorization and a reviewed migration plan.
- Preserve newspaper/quiz content and editor workflows. Do not replace working editing flows with prompts or placeholder controls.

## Required workflow
1. Inspect current source, README, Supabase configuration/migrations, scripts, and workflows.
2. Define user journey, acceptance criteria, affected files, and rollback path.
3. Make focused changes on a feature branch; preserve existing behavior.
4. Test editor load/save, validation, error/loading states, permissions, and responsive layout as applicable.
5. Verify secrets are absent and authorization is enforced.
6. Report exact files, checks actually run, results, and anything not verified.

## Quality
Prioritize polished, coherent admin UX, accessible forms, clear save states, safe destructive actions, data integrity, and mobile usability. Never claim deployment or tests succeeded without evidence.
