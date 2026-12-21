import BoringAvatar from "boring-avatars";
import { cn } from "@/lib/cn";
import { useTheme } from "@/lib/theme";

/** Monochrome palette per theme, so a generated avatar stays legible on both surfaces. */
const PALETTES = {
  light: ["#111113", "#3f3f46", "#71717a", "#a1a1aa", "#d4d4d8"],
  dark: ["#f4f4f5", "#d4d4d8", "#a1a1aa", "#71717a", "#3f3f46"],
};

type AvatarVariant = "marble" | "beam" | "pixel" | "sunset" | "ring" | "bauhaus" | "geometric" | "abstract";

/**
 * Deterministic generated avatar (boring-avatars) in the Parley monochrome
 * palette. Decorative by default: the name is always shown next to it.
 */
export function Avatar({
  name,
  size = 32,
  variant = "marble",
  className,
}: {
  name: string;
  size?: number;
  variant?: AvatarVariant;
  className?: string;
}) {
  const { resolved } = useTheme();
  return (
    <span className={cn("inline-flex shrink-0 overflow-hidden rounded-full", className)} aria-hidden="true">
      <BoringAvatar size={size} name={name} variant={variant} colors={PALETTES[resolved]} />
    </span>
  );
}
