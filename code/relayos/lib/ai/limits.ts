// Monthly AI actions per plan. Pricing is a hypothesis; tune once real usage exists.
export const AI_MONTHLY_LIMITS: Record<string, number> = { free: 50, starter: 500, pro: 2000, business: 10000 };
export const aiLimitFor = (plan: string) => AI_MONTHLY_LIMITS[plan] ?? AI_MONTHLY_LIMITS.free;
