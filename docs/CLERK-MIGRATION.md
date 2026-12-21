# Clerk migration (Convex Auth → Clerk)

Status: **in progress** (2026-12-21). Clerk is live in development; Convex Auth is kept as a rollback path.
Clerk application: `app_3NmalKVUDmDAyJmpJvDIdgPj8jB` ("Parley"), development instance.
Issuer domain: `https://welcome-moccasin-9637.clerk.accounts.dev` (stored as `CLERK_JWT_ISSUER_DOMAIN` on the Convex deployment).

## What is set up

- **Backend trusts Clerk.** `convex/auth.config.ts` lists both providers: the Convex Auth site URL (until cutover) and `CLERK_JWT_ISSUER_DOMAIN` with `applicationID: "convex"`. The variable is declared in `convex/convex.config.ts`, so deploys fail early if it is missing.
- **One resolver for the app user.** `convex/lib/identity.ts` exports `getAuthUserId`, which every module now imports instead of `@convex-dev/auth/server`. It checks the issuer first: Clerk identities resolve through `users.clerkId` (index `by_clerk_id`), fall back to a verified email match, and actions (no db) resolve through `identity:resolve` (`convex/identity.ts`). Anything else goes to Convex Auth, so existing sessions keep working.
- **users table extended, not replaced.** `convex/schema.ts` spreads `authTables.users` fields and adds optional `clerkId`, keeping the `email`/`phone` indexes. App tables (`userProfiles`, `memberships`, …) still reference `users._id`, so no data moves.
- **Identity sync.** `users.syncClerk` links a Clerk identity (by clerkId, else by email) or inserts a users row, then runs the same bootstrap as before (workspace, owner membership, profile, subscription, usage). `Provisioned` in `src/App.tsx` calls it before rendering `/app`, `/onboarding` and `/invite/:token`.
- **Frontend.** `src/main.tsx` uses `ClerkProvider` + `ConvexProviderWithClerk` (`convex/react-clerk`). `src/features/auth/Login.tsx` renders Clerk's `<SignIn>` with social buttons hidden; `AppShell` signs out through `useClerk()`. Clerk's `convex` JWT template (`aud: convex`) was created through the Backend API.
- **Instance settings.** Phone sign-in/sign-up was removed at the owner's request: email and username only.

## Why not move the users' data

Clerk identities are linked onto the existing `users` rows. `memberships.userId`, `userProfiles.userId` and every other reference stay valid, and the user keeps their workspace. Only the `clerkId` field is new.

## Remaining before cutover

1. **Import or invite existing users.** Production users (if any) need Clerk accounts; link by verified email on first sign-in, or import through the Clerk Backend API. Decide: import vs. invite-only.
2. **QA scripts.** The ten `qa/*.mjs` scripts click "Use the test account (dev only)", which Clerk removed from the UI. Replace with a Clerk test user (`qa/clerk-login.mjs` shows the flow) or `@clerk/testing`.
3. **Webhook or lazy sync.** `users.syncClerk` currently runs from the client after sign-in. For production, add a Clerk webhook (`user.created`/`user.updated`) via a Convex HTTP action with `CLERK_WEBHOOK_SECRET`, or accept the lazy path (the email fallback covers the race).
4. **Remove the Convex Auth path**: `@convex-dev/auth`, `convex/auth.ts`, `auth.addHttpRoutes` in `convex/http.ts`, the Convex Auth provider entry in `auth.config.ts`, its env vars (`AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_RESEND_KEY`, `JWKS`, `JWT_PRIVATE_KEY`), the test-login provider and `convex/devAuth.ts` rate-limit helper, and `authTables` from the schema (keep an explicit `users` table). Re-run the tests.
5. **Theme the Clerk components** to the design system (light and dark), or replace `<SignIn>` with a custom flow.

## Rollback

Until step 2, revert the frontend provider (`src/main.tsx`, `Login.tsx`, `AppShell` sign-out) and `auth.config.ts`; Convex Auth sessions and tables are untouched, and the `clerkId` column is optional.
