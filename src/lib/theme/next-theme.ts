export type Theme = "system" | "light" | "dark";

/** From system, the first click goes to the opposite of what the visitor sees, so it always shows. */
export function nextTheme(current: Theme, deviceIsDark: boolean): Theme {
  const order: Theme[] = deviceIsDark ? ["system", "light", "dark"] : ["system", "dark", "light"];
  return order[(order.indexOf(current) + 1) % order.length];
}
