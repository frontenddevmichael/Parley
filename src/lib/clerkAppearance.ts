/**
 * Clerk appearance variables matched to the Parley tokens, per resolved theme.
 * Returned as a plain object: Clerk's own types validate it at the call site.
 */
export function clerkVariables(resolved: "light" | "dark") {
  const dark = resolved === "dark";
  return {
    colorPrimary: dark ? "#f4f4f5" : "#111113",
    colorTextOnPrimaryBackground: dark ? "#111113" : "#f4f4f5",
    colorBackground: dark ? "#18181b" : "#ffffff",
    colorText: dark ? "#f4f4f5" : "#111113",
    colorTextSecondary: dark ? "#a1a1aa" : "#6b6b78",
    colorInputBackground: dark ? "#202024" : "#f0f0f2",
    colorInputText: dark ? "#f4f4f5" : "#111113",
    colorNeutral: dark ? "#f4f4f5" : "#111113",
    borderRadius: "11px",
    fontFamily: '"Geist Variable", ui-sans-serif, system-ui, sans-serif',
  };
}
