import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";

type State = { error: Error | null };

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("UI error", error.message, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-5">
          <div className="card max-w-md text-center">
            <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Something broke on this screen</h1>
            <p className="mt-2 text-[15px] text-[var(--text-2)]">
              Reload the page. If it happens again, send this message to support: {this.state.error.message}
            </p>
            <Button className="mt-5" onClick={() => window.location.reload()}>
              Reload the page
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
