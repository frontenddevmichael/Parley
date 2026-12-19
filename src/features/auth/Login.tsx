import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useConvexAuth, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Chip } from "@/components/ui/Chip";
import { cn } from "@/lib/cn";

function friendlyAuthError(message: string): string {
  if (/expired/i.test(message)) return "That code has expired. Request a new one.";
  if (/invalid|incorrect|verification/i.test(message)) return "That code is not right. Check it and try again.";
  if (/rate/i.test(message)) return "Too many tries. Wait a minute and try again.";
  return "Sign-in failed. Try again, or use another method.";
}

export function Login() {
  const { isAuthenticated } = useConvexAuth();
  const providers = useQuery(api.users.authProviders);
  const { signIn } = useAuthActions();
  const navigate = useNavigate();

  const [step, setStep] = useState<"start" | "code">("start");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState<string[]>(Array(6).fill(""));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cells = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (isAuthenticated) navigate("/app", { replace: true });
  }, [isAuthenticated, navigate]);

  if (isAuthenticated) return <Navigate to="/app" replace />;

  const sendCode = async (targetEmail: string) => {
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    setBusy(true);
    try {
      await signIn("resend", { email: targetEmail.trim() });
      setStep("code");
      setCode(Array(6).fill(""));
      window.setTimeout(() => cells.current[0]?.focus(), 50);
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : ""));
    } finally {
      setBusy(false);
    }
  };

  const handleEmail = async (event: FormEvent) => {
    event.preventDefault();
    await sendCode(email);
  };

  const verifyCode = async (value: string) => {
    setError(null);
    setBusy(true);
    try {
      await signIn("resend", { email: email.trim(), code: value });
      navigate("/app", { replace: true });
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : ""));
    } finally {
      setBusy(false);
    }
  };

  const onCodeChange = (index: number, value: string) => {
    const digits = value.replace(/\D/g, "").slice(-1);
    const next = [...code];
    next[index] = digits;
    setCode(next);
    if (digits && index < 5) cells.current[index + 1]?.focus();
    const joined = next.join("");
    if (joined.length === 6) void verifyCode(joined);
  };

  const onCodePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!text) return;
    event.preventDefault();
    const next = Array(6).fill("");
    for (let i = 0; i < text.length; i++) next[i] = text[i];
    setCode(next);
    if (text.length === 6) void verifyCode(text);
    else cells.current[text.length]?.focus();
  };

  const onCodeKeyDown = (index: number, key: string) => {
    if (key === "Backspace" && !code[index] && index > 0) {
      cells.current[index - 1]?.focus();
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-5 py-10">
      <div className="w-full max-w-[400px]">
        <div className="card">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-[var(--r-xs)] bg-[var(--ink)] text-[13px] font-semibold text-[var(--ink-text)]">
              P
            </span>
            <span className="text-[17px] font-semibold tracking-[-0.01em]">Parley</span>
          </div>
          <h1 className="mt-6 text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Sign in to Parley</h1>
          <p className="mt-1.5 text-[15px] leading-6 text-[var(--text-2)]">
            Sign in to answer customers and teach Parley what your business does.
          </p>

          {providers === undefined ? (
            <div className="mt-6 flex flex-col gap-3">
              <div className="skeleton h-11 w-full" />
              <div className="skeleton h-11 w-full" />
            </div>
          ) : step === "start" ? (
            <div className="mt-6 flex flex-col gap-4">
              <div>
                <Button
                  variant="secondary"
                  className="w-full"
                  disabled={!providers.google || busy}
                  onClick={() => void signIn("google")}
                >
                  Continue with Google
                </Button>
                {!providers.google && (
                  <p className="mt-2 flex items-center gap-2 text-[13px] text-[var(--text-3)]">
                    <Chip>Not configured</Chip> Google sign-in needs AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET on the Convex deployment.
                  </p>
                )}
              </div>

              <div className="flex items-center gap-3">
                <span className="h-px flex-1 bg-[var(--hairline)]" />
                <span className="text-[12px] text-[var(--text-3)]">or</span>
                <span className="h-px flex-1 bg-[var(--hairline)]" />
              </div>

              <form onSubmit={handleEmail} className="flex flex-col gap-2.5">
                <label htmlFor="email" className="text-[13px] font-medium text-[var(--text-2)]">
                  Email
                </label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@business.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy}
                />
                <Button type="submit" className="w-full" disabled={!providers.resend || busy}>
                  {busy ? "Sending code…" : "Email me a code"}
                </Button>
                {!providers.resend && (
                  <p className="mt-1 flex items-center gap-2 text-[13px] text-[var(--text-3)]">
                    <Chip>Not configured</Chip> Email codes need AUTH_RESEND_KEY on the Convex deployment.
                  </p>
                )}
              </form>

              {providers.testLogin && (
                <Button
                  variant="ghost"
                  className="w-full"
                  disabled={busy}
                  onClick={async () => {
                    setError(null);
                    setBusy(true);
                    try {
                      await signIn("test-login");
                      navigate("/app", { replace: true });
                    } catch (err) {
                      setError(friendlyAuthError(err instanceof Error ? err.message : ""));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Use the test account (dev only)
                </Button>
              )}

              {error && (
                <p role="alert" className="text-[13px] font-medium text-[var(--danger)]">
                  {error}
                </p>
              )}
            </div>
          ) : (
            <div className="mt-6 flex flex-col gap-4">
              <div>
                <h2 className="text-[17px] leading-6 font-semibold tracking-[-0.01em]">Enter the code</h2>
                <p className="mt-1 text-[13px] leading-5 text-[var(--text-2)]">
                  We sent a 6-digit code to <span className="font-medium text-[var(--text-1)]">{email}</span>.
                </p>
              </div>
              <div className="flex justify-between gap-2" role="group" aria-label="6-digit sign-in code">
                {code.map((digit, index) => (
                  <input
                    key={index}
                    ref={(el) => {
                      cells.current[index] = el;
                    }}
                    inputMode="numeric"
                    autoComplete={index === 0 ? "one-time-code" : "off"}
                    aria-label={`Digit ${index + 1}`}
                    value={digit}
                    onChange={(e) => onCodeChange(index, e.target.value)}
                    onKeyDown={(e) => onCodeKeyDown(index, e.key)}
                    onPaste={onCodePaste}
                    disabled={busy}
                    className={cn(
                      "h-12 w-full rounded-[var(--r-sm)] border-0 bg-[var(--bg-surface)] text-center text-[20px] font-semibold text-[var(--text-1)] shadow-[var(--sh-1)] focus:shadow-[0_0_0_1.5px_var(--accent)] focus:outline-none",
                    )}
                  />
                ))}
              </div>
              {error && (
                <p role="alert" className="text-[13px] font-medium text-[var(--danger)]">
                  {error}
                </p>
              )}
              <Button
                variant="secondary"
                className="w-full"
                disabled={busy}
                onClick={() => {
                  setStep("start");
                  setError(null);
                  setCode(Array(6).fill(""));
                }}
              >
                Use a different email
              </Button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void sendCode(email)}
                className="cursor-pointer border-0 bg-transparent text-[13px] text-[var(--text-2)] underline underline-offset-2 disabled:opacity-50"
              >
                Request a new code
              </button>
            </div>
          )}
        </div>
        <p className="mt-5 text-center text-[12px] leading-4 text-[var(--text-3)]">
          By continuing you agree to keep customer conversations private.
        </p>
      </div>
    </div>
  );
}
