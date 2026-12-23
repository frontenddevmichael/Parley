# Production launch checklist

The app runs on the development Convex deployment and the Clerk development instance. To go live, do these steps in order. Items marked **you** need an account, a domain, or a payment.

## 1. Clerk production instance (**you**)

1. Create the production instance in the Clerk dashboard and attach a domain (for example `clerk.yourdomain.com`). DNS records must be verified.
2. Enable email sign-in. Send email through Clerk's own provider, or set up your SMTP/Resend in Clerk.
3. Create the JWT template named `convex` with audience `convex` (the development instance needed this; production likely does too).
4. Decide what to do with existing users: invite-only, or import them through the Clerk Backend API, then link by verified email on first sign-in (see `docs/CLERK-MIGRATION.md` step 1).
5. Collect `VITE_CLERK_PUBLISHABLE_KEY` (`pk_live_...`) for Vercel and `CLERK_JWT_ISSUER_DOMAIN` (for example `https://clerk.yourdomain.com`) for Convex.

## 2. Convex production deployment (**you**)

1. Create the production deployment: `npx convex deploy` (log in first; it can create the prod deployment and deploy the functions).
2. Set the environment variables on the production deployment (`npx convex env set --prod NAME value`):
   - `CLERK_JWT_ISSUER_DOMAIN`, `CLERK_SECRET_KEY`
   - `ANTHROPIC_API_KEY` or `OPENROUTER_API_KEY` (+ `OPENROUTER_BASE_URL`), `ANSWER_MODEL`, `EXTRACT_MODEL` (pick a vision-capable model for photo OCR), `EMBEDDINGS_API_KEY`, `EMBEDDINGS_MODEL`, `EMBEDDINGS_API_URL`
   - `ENCRYPTION_KEY` (new 32 random bytes, base64; do not reuse the dev key)
   - `RESEND_API_KEY`, `NOTIFY_FROM_EMAIL`, `SITE_URL` (the public https URL)
   - `PAYSTACK_SECRET_KEY`, `PAYSTACK_PLAN_STARTER`, `PAYSTACK_PLAN_GROWTH`
   - `META_APP_ID`, `META_APP_CONFIG_ID`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, `WHATSAPP_OWNER_TEMPLATE`
   - `TRANSCRIBE_API_KEY`, optional `TRANSCRIBE_MODEL`
   - Do **not** set `ALLOW_TEST_LOGIN` or `QA_TEST_EMAIL` in production.
3. Seed plans and templates on production: `npx convex run --prod seed:seed`. Set the Paystack plan codes **before** seeding, because the seed only writes them when a plan row is inserted.
4. Point webhooks at the production site URL (`https://<PROD>.convex.site`):
   - Paystack: `POST /webhooks/paystack`
   - WhatsApp: `GET/POST /webhooks/whatsapp`
   - Instagram: `GET/POST /webhooks/instagram`

## 3. Vercel (**you**)

1. Import the repo in Vercel. `vercel.json` already sets the build (`npm run build`), output (`dist`) and the SPA rewrite to `/index.html`.
2. Environment variables for the frontend: `VITE_CONVEX_URL` (the production `https://<PROD>.convex.cloud`) and `VITE_CLERK_PUBLISHABLE_KEY`.
3. Deploy, then set the custom domain.
4. If you host the chat widget from a public path, publish the `npm run build:widget` output (`widget/dist/widget.js`) too.

## 4. Before you announce launch

- Sign up with a fresh email, finish onboarding, add a source, review and confirm facts, test in Sandbox.
- Upgrade and downgrade a plan with a Paystack test card, then confirm the webhook changed `workspaces.plan`.
- Send a WhatsApp message and an Instagram DM to a live bot; check the handoff email and owner alert.
- Copy a widget install snippet on a test page and send a message.
- Run Lighthouse mobile on `/` and `/app` (see `qa/lighthouse-landing.mjs`, `qa/lighthouse.mjs`) and open `/pricing`, `/login` in light and dark on a phone.
- Check `docs/LAUNCH.md` sign-off items with the owner.

## Known gaps at handoff

- Clerk cutover cleanup is not done: the Convex Auth code path stays as the rollback until production sign-in is confirmed (see `docs/CLERK-MIGRATION.md` step 4 and `docs/DECISIONS.md`).
- Dashboard Lighthouse performance after Clerk was 56 on the dev machine at 4x CPU throttle (Clerk's hosted SDK is the main cost); accessibility is 100. Re-measure on production.
- Live image OCR needs a vision-capable `EXTRACT_MODEL`; see `BLOCKERS.md` B3.
