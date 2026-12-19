import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";

export function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-5">
      <div className="max-w-sm text-center">
        <p className="tabular text-[44px] leading-[48px] font-semibold tracking-[-0.03em] text-[var(--text-1)]">404</p>
        <h1 className="mt-2 text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">This page does not exist</h1>
        <p className="mt-2 text-[15px] text-[var(--text-2)]">Check the link, or go back to your workspace.</p>
        <Link to="/app" className="mt-5 inline-block">
          <Button>Open overview</Button>
        </Link>
      </div>
    </div>
  );
}
