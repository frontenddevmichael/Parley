import { v } from "convex/values";

export const roleValidator = v.union(
  v.literal("owner"),
  v.literal("admin"),
  v.literal("editor"),
  v.literal("viewer"),
);
export type Role = "owner" | "admin" | "editor" | "viewer";

export const ROLE_RANK: Record<Role, number> = { viewer: 1, editor: 2, admin: 3, owner: 4 };

export const factCategoryValidator = v.union(
  v.literal("pricing"),
  v.literal("products"),
  v.literal("delivery"),
  v.literal("payments"),
  v.literal("returns"),
  v.literal("hours"),
  v.literal("location"),
  v.literal("contact"),
  v.literal("policies"),
  v.literal("other"),
);
export type FactCategory =
  | "pricing"
  | "products"
  | "delivery"
  | "payments"
  | "returns"
  | "hours"
  | "location"
  | "contact"
  | "policies"
  | "other";

export const FACT_CATEGORIES: FactCategory[] = [
  "pricing",
  "products",
  "delivery",
  "payments",
  "returns",
  "hours",
  "location",
  "contact",
  "policies",
  "other",
];
