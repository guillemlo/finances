import Big from "big.js";

/** Import mensual que falta per arribar a un objectiu a temps, comptant el mes actual. */
export function monthlyNeeded(goal: { target: string; saved: string; date: string | null }, today: string): string | null {
  const left = new Big(goal.target).minus(goal.saved);
  if (!goal.date || goal.date <= today || left.lte(0)) return null;
  const [y, m] = goal.date.split("-").map(Number);
  const [ty, tm] = today.split("-").map(Number);
  const months = Math.max(1, (y - ty) * 12 + (m - tm));
  return left.div(months).round(2, Big.roundUp).toFixed(2);
}
