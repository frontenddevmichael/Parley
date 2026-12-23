import { AuthConfig } from "convex/server";
import { env } from "./_generated/server";

export default {
  providers: [
    // Clerk is the only sign-in provider. Its Frontend API URL is the issuer.
    {
      domain: env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
