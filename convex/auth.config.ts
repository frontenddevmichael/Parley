import { AuthConfig } from "convex/server";
import { env } from "./_generated/server";

const convexSiteUrl = process.env.CONVEX_SITE_URL;

export default {
  providers: [
    // Convex Auth stays valid during the Clerk migration; drop it after cutover.
    ...(convexSiteUrl ? [{ domain: convexSiteUrl, applicationID: "convex" }] : []),
    // Clerk (its Frontend API URL is the issuer).
    {
      domain: env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
