import { useEffect, useState } from "react";

/** True only after `delay` ms have passed, so short waits never flash a loader. */
export function useDelayedFlag(delay: number): boolean {
  const [flag, setFlag] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setFlag(true), delay);
    return () => window.clearTimeout(id);
  }, [delay]);
  return flag;
}
