import { convexAuth } from "@convex-dev/auth/server";
import Google from "@auth/core/providers/google";
import Resend from "@auth/core/providers/resend";
import { ConvexCredentials } from "@convex-dev/auth/providers/ConvexCredentials";
import { internal } from "./_generated/api";

const googleConfigured = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
const resendConfigured = Boolean(process.env.AUTH_RESEND_KEY);
const testLoginAllowed =
  process.env.ALLOW_TEST_LOGIN === "true" && (process.env.CONVEX_DEPLOYMENT ?? "").startsWith("dev:");

const testLogin = ConvexCredentials({
  id: "test-login",
  authorize: async (credentials, ctx) => {
    const email =
      typeof credentials.email === "string" ? credentials.email : (process.env.QA_TEST_EMAIL ?? "");
    if (!process.env.QA_TEST_EMAIL || email !== process.env.QA_TEST_EMAIL) {
      throw new Error("Test login is not allowed for this email.");
    }
    const userId = await ctx.runMutation(internal.devAuth.findOrCreateUser, { email });
    return { userId };
  },
});

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    ...(googleConfigured ? [Google] : []),
    ...(resendConfigured ? [Resend] : []),
    ...(testLoginAllowed ? [testLogin] : []),
  ],
  callbacks: {
    async afterUserCreatedOrUpdated(ctx, { userId }) {
      await ctx.runMutation(internal.users.bootstrap, { userId });
    },
  },
});
