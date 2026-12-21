// Plans and prices: one source for the landing page, billing and limits. Prices are a launch hypothesis.
// Feature lines are i18n keys; keep the AI numbers in step with lib/ai/limits.ts (a test checks this).
export type PlanId = "free" | "starter" | "pro" | "business";
export const PLANS: { id: PlanId; name: string; priceEur: number; blurb: string; seats: number; features: string[] }[] = [
  { id: "free", name: "Free", priceEur: 0, blurb: "Try it with your own inbox.", seats: 2, features: ["50 AI actions / month", "Up to 2 users", "Inbox, leads, tasks", "Online booking page"] },
  { id: "starter", name: "Starter", priceEur: 29, blurb: "For a small shop with one front desk.", seats: 3, features: ["500 AI actions / month", "Up to 3 users", "Email in and out", "AI reply drafts and agents"] },
  { id: "pro", name: "Pro", priceEur: 79, blurb: "For busy teams handling many inquiries.", seats: 10, features: ["2,000 AI actions / month", "Up to 10 users", "Automations", "Priority support"] },
  { id: "business", name: "Business", priceEur: 199, blurb: "For several locations or high volume.", seats: 50, features: ["10,000 AI actions / month", "Up to 50 users", "Everything in Pro", "Onboarding help"] },
];
export const planById = (id: string) => PLANS.find((p) => p.id === id) ?? PLANS[0];
export const seatLimit = (plan: string) => planById(plan).seats;
