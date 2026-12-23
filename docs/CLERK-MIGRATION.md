# Clerk migration (Convex Auth → Clerk)

Status: **cutover done on dev (2026-12-23)**. Clerk is the only sign-in provider; the Convex Auth path is removed.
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

## Done at cutover (2026-12-23)

- ~~**QA scripts.**~~ All `qa/*.mjs` scripts use `clerkSignIn` from `qa/_auth.mjs`, which adds the saved session from `qa/storageState.json` (or signs in through the real form when `QA_CLERK_PASSWORD` is set).
- ~~**Theme the Clerk components.**~~ `src/lib/clerkAppearance.ts` maps Clerk variables to the tokens per theme and is used by `Login.tsx` and `Profile.tsx`.
- ~~**Remove the Convex Auth path.**~~ Removed `@convex-dev/auth`, `convex/auth.ts`, `convex/devAuth.ts`, `tests/devAuth.test.ts`, `auth.addHttpRoutes` in `convex/http.ts`, the Convex Auth provider in `auth.config.ts`, `authTables` from the schema (explicit `users` table kept, `clerkId` index kept), the old auth env vars from `.env.example` and the dev deployment. `convex/lib/identity.ts` only accepts the Clerk issuer. Tests use Clerk identities (`tests/helpers.ts`: issuer stub + `clerkId = userId`). `npm run check` passes (28 files, 243 tests) and `npx convex dev --once` deployed the schema change.
- **Lazy sync stays.** `users.syncClerk` still runs from the client after sign-in; the email fallback covers a race. Revisit a Clerk webhook (`user.created`/`user.updated` + `CLERK_WEBHOOK_SECRET`) only if production needs it.

## Remaining before production

1. **Import or invite existing users.** Production users (if any) need Clerk accounts; link by verified email on first sign-in, or import through the Clerk Backend API. Decide: import vs. invite-only.
2. **Production Clerk instance** (see `docs/LAUNCH.md`).

## Rollback

Rollback now means reverting the cutover change (the Convex Auth files, dependency and schema tables come back from git) and redeploying. The old auth tables were dropped from the dev schema, so existing Convex Auth sessions are gone; all current users sign in with Clerk.
