import { ClerkProvider, useAuth } from "@clerk/react";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import App from "@/App";

const convexUrl = import.meta.env.VITE_CONVEX_URL as string | undefined;
if (!convexUrl) {
  throw new Error("VITE_CONVEX_URL is not set. Run `npx convex dev` to create .env.local.");
}
const client = new ConvexReactClient(convexUrl);

/** Clerk + Convex providers and the app routes. Loaded as its own chunk. */
export default function ClerkApp({ signedInHint = false }: { signedInHint?: boolean }) {
  return (
    <ClerkProvider
      publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string}
      afterSignOutUrl="/login"
      signInFallbackRedirectUrl="/app"
      signUpFallbackRedirectUrl="/app"
    >
      <ConvexProviderWithClerk client={client} useAuth={useAuth}>
        <App signedInHint={signedInHint} />
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}
