import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { Loader } from "@/components/ui/Loader";
import { useToast } from "@/components/ui/Toast";
import { useTheme, type ThemeChoice } from "@/lib/theme";

const THEMES: ThemeChoice[] = ["system", "light", "dark"];

export function DevKit() {
  const { theme, resolved, setTheme } = useTheme();
  const { toast } = useToast();
  const [value, setValue] = useState("");
  const [fillLevel, setFillLevel] = useState(0.4);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] px-8 py-10">
      <div className="mx-auto max-w-[900px]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Design kit</h1>
            <p className="text-[13px] text-[var(--text-3)]">
              Dev only. Theme: {theme} ({resolved})
            </p>
          </div>
          <div className="flex gap-2">
            {THEMES.map((choice) => (
              <Button
                key={choice}
                size="sm"
                variant={theme === choice ? "primary" : "secondary"}
                onClick={() => setTheme(choice)}
              >
                {choice}
              </Button>
            ))}
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-6">
          <Card className="flex flex-col gap-4">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Buttons</h2>
            <div className="flex flex-wrap items-center gap-3">
              <Button>Confirm fact</Button>
              <Button variant="secondary">Add source</Button>
              <Button variant="ghost">Cancel</Button>
              <Button disabled>Disabled</Button>
              <Button size="sm">Small</Button>
            </div>
          </Card>

          <Card className="flex flex-col gap-4">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Chips</h2>
            <div className="flex flex-wrap gap-2">
              <Chip>Pending</Chip>
              <Chip tone="accent">Confirmed</Chip>
              <Chip tone="warn">Needs review</Chip>
              <Chip tone="danger">Failed</Chip>
            </div>
          </Card>

          <Card className="flex flex-col gap-4">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Input</h2>
            <label htmlFor="kit-input" className="text-[13px] font-medium text-[var(--text-2)]">
              Label
            </label>
            <Input
              id="kit-input"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Delivery within Lagos costs ₦2,500"
            />
          </Card>

          <Card className="flex flex-col gap-4">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Skeleton and toast</h2>
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-24 w-2/3" />
            <div>
              <Button variant="secondary" onClick={() => toast("Added to knowledge", { undo: () => undefined })}>
                Show toast
              </Button>
            </div>
          </Card>

          <Card className="flex flex-col gap-4">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Loader</h2>
            <p className="text-[13px] leading-5 text-[var(--text-2)]">
              The mark in motion. swap = waiting, fill = progress, talk = working. Reduced motion holds the mark still and pulses it.
            </p>
            {(["light", "dark"] as const).map((mode) => (
              <div key={mode} data-theme={mode} className="rounded-[var(--r-md)] bg-[var(--bg-canvas)] p-4">
                <p className="mb-3 text-[11px] uppercase tracking-[0.08em] text-[var(--text-3)]">{mode}</p>
                <div className="flex flex-col gap-4">
                  {(["swap", "talk"] as const).map((variant) => (
                    <div key={variant} className="flex items-center gap-6">
                      <span className="w-14 text-[12px] text-[var(--text-2)]">{variant}</span>
                      {[16, 32, 64].map((size) => (
                        <Loader key={size} variant={variant} size={size} label={`${variant} ${size}`} />
                      ))}
                    </div>
                  ))}
                  <div className="flex items-center gap-6">
                    <span className="w-14 text-[12px] text-[var(--text-2)]">fill</span>
                    {[16, 32, 64].map((size) => (
                      <Loader key={size} variant="fill" size={size} progress={fillLevel} label={`fill ${size}`} />
                    ))}
                    <span className="tabular text-[11px] text-[var(--text-3)]">{Math.round(fillLevel * 100)}%</span>
                  </div>
                </div>
              </div>
            ))}
            <label className="flex items-center gap-3 text-[13px] text-[var(--text-2)]">
              Fill progress
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(fillLevel * 100)}
                onChange={(event) => setFillLevel(Number(event.target.value) / 100)}
                aria-label="Fill progress"
                className="flex-1 accent-[var(--accent)]"
              />
            </label>
            <div className="flex items-center gap-3">
              <Loader variant="talk" size={16} label="Working" />
              <span className="text-[13px] text-[var(--text-2)]">talk at 16 in a working state</span>
            </div>
          </Card>

          <Card className="flex flex-col gap-3">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Type scale</h2>
            <p className="text-[34px] leading-[40px] font-semibold tracking-[-0.02em]">Display 34</p>
            <p className="text-[24px] leading-[30px] font-semibold tracking-[-0.015em]">Title 24</p>
            <p className="text-[17px] leading-6 font-semibold tracking-[-0.01em]">Heading 17</p>
            <p className="text-[15px] leading-6">Body 15</p>
            <p className="text-[13px] leading-[18px] font-medium">Label 13</p>
            <p className="text-[12px] leading-4 text-[var(--text-3)]">Caption 12</p>
            <p className="tabular text-[44px] leading-[48px] font-semibold tracking-[-0.03em]">₦12,500</p>
          </Card>
        </div>
      </div>
    </div>
  );
}
