import { internalMutation } from "./_generated/server";
import type { FactCategory } from "./lib/validators";

type TemplateSeed = {
  key: string;
  name: string;
  description: string;
  starterQuestions: Array<{ category: FactCategory; question: string }>;
};

const PLANS = [
  {
    key: "free",
    name: "Free",
    priceKobo: 0,
    limits: { conversations: 50, pages: 25, bots: 1, members: 2, whiteLabel: false },
  },
  {
    key: "starter",
    name: "Starter",
    priceKobo: 1_500_000,
    limits: { conversations: 500, pages: 100, bots: 2, members: 4, whiteLabel: false },
  },
  {
    key: "growth",
    name: "Growth",
    priceKobo: 4_500_000,
    limits: { conversations: 3000, pages: 500, bots: 5, members: 10, whiteLabel: true },
  },
];

const TEMPLATES: TemplateSeed[] = [
  {
    key: "fashion",
    name: "Fashion",
    description: "Clothing and accessories stores.",
    starterQuestions: [
      { category: "delivery", question: "How long does delivery take, and how much does it cost?" },
      { category: "returns", question: "Can a customer return or exchange an item?" },
      { category: "payments", question: "What payment methods do you accept?" },
      { category: "pricing", question: "Do you have a size guide or price range?" },
    ],
  },
  {
    key: "food",
    name: "Food",
    description: "Restaurants, catering, and food delivery.",
    starterQuestions: [
      { category: "delivery", question: "Which areas do you deliver to, and what is the fee?" },
      { category: "hours", question: "What are your opening hours?" },
      { category: "products", question: "What are your most popular items?" },
      { category: "payments", question: "How can a customer pay?" },
    ],
  },
  {
    key: "beauty",
    name: "Beauty",
    description: "Salons, skincare, and beauty services.",
    starterQuestions: [
      { category: "hours", question: "What are your opening hours?" },
      { category: "location", question: "Where are you located?" },
      { category: "pricing", question: "What do your services cost?" },
      { category: "policies", question: "What is your cancellation policy?" },
    ],
  },
  {
    key: "services",
    name: "Services",
    description: "Professional and home services.",
    starterQuestions: [
      { category: "pricing", question: "How do you price your services?" },
      { category: "contact", question: "How can a customer book or reach you?" },
      { category: "hours", question: "What are your working hours?" },
      { category: "policies", question: "What should a customer know before booking?" },
    ],
  },
  {
    key: "retail",
    name: "Retail",
    description: "Shops and online stores.",
    starterQuestions: [
      { category: "delivery", question: "How do you deliver, and what does it cost?" },
      { category: "returns", question: "What is your return policy?" },
      { category: "payments", question: "Which payment methods do you accept?" },
      { category: "products", question: "What do you sell?" },
    ],
  },
  {
    key: "other",
    name: "Other",
    description: "Any other kind of business.",
    starterQuestions: [
      { category: "products", question: "What do you sell or offer?" },
      { category: "pricing", question: "How much do your products or services cost?" },
      { category: "delivery", question: "How do customers get what they order?" },
      { category: "contact", question: "How can customers reach you?" },
    ],
  },
];

export const seed = internalMutation({
  args: {},
  handler: async (ctx) => {
    let inserted = 0;
    const planCode = (key: string): string | undefined => {
      if (key === "starter") return process.env.PAYSTACK_PLAN_STARTER?.trim() || undefined;
      if (key === "growth") return process.env.PAYSTACK_PLAN_GROWTH?.trim() || undefined;
      return undefined;
    };
    for (const plan of PLANS) {
      const existing = await ctx.db
        .query("plans")
        .withIndex("by_key", (q) => q.eq("key", plan.key))
        .unique();
      if (!existing) {
        const paystackPlanCode = planCode(plan.key);
        await ctx.db.insert("plans", {
          ...plan,
          ...(paystackPlanCode ? { paystackPlanCode } : {}),
        });
        inserted += 1;
      }
    }
    for (const template of TEMPLATES) {
      const existing = await ctx.db
        .query("templates")
        .withIndex("by_key", (q) => q.eq("key", template.key))
        .unique();
      if (!existing) {
        await ctx.db.insert("templates", template);
        inserted += 1;
      }
    }
    return { inserted };
  },
});
