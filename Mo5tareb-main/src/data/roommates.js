import { BUDGET } from "./listings";
export const BUDGET_STEPS = Array.from({ length: (BUDGET.max - BUDGET.min) / 500 + 1 }, (_, i) => BUDGET.min + i * 500);
