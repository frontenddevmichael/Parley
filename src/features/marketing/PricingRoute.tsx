import { ConvexProvider, ConvexReactClient } from "convex/react";
import { PricingPublic } from "./PricingPublic";

const convexUrl = import.meta.env.VITE_CONVEX_URL as string | undefined;
if (!convexUrl) {
  throw new Error("VITE_CONVEX_URL is not set. Run `npx convex dev` to create .env.local.");
}
const client = new ConvexReactClient(convexUrl);

/** Public pricing path: Convex for the public plans query only, no Clerk. */
export default function PricingRoute() {
  return (
    <ConvexProvider client={client}>
      <PricingPublic />
    </ConvexProvider>
  );
}
