import { useEffect } from "react";

/**
 * Cursor feedback for the custom pointer set.
 * - Marks the root while the main mouse button is held so CSS swaps the arrow
 *   for the pressed arrow image.
 * - Draws a soft click pulse at the pointer (mouse only, off with reduced motion).
 */
export function CursorFX() {
  useEffect(() => {
    const root = document.documentElement;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

    const clearPressed = () => {
      delete root.dataset.cursorPressed;
    };

    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      root.dataset.cursorPressed = "true";
      if (reduce.matches) return;

      const ring = document.createElement("span");
      ring.className = "cursor-ring";
      ring.style.left = `${event.clientX}px`;
      ring.style.top = `${event.clientY}px`;
      const remove = () => ring.remove();
      ring.addEventListener("animationend", remove, { once: true });
      document.body.appendChild(ring);
      window.setTimeout(remove, 600);
    };

    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", clearPressed, true);
    window.addEventListener("pointercancel", clearPressed, true);
    window.addEventListener("blur", clearPressed);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", clearPressed, true);
      window.removeEventListener("pointercancel", clearPressed, true);
      window.removeEventListener("blur", clearPressed);
      clearPressed();
    };
  }, []);

  return null;
}
