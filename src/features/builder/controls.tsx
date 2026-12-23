import { useState, type ReactNode } from "react";
import { X } from "@/components/icons";
import { cn } from "@/lib/cn";

/** Borderless field: sits straight on the canvas with one hairline under it. */
export const lineField =
  "line-field w-full rounded-none border-0 border-b border-[var(--line)] bg-transparent px-0 text-[var(--text-1)] placeholder:text-[var(--ink-3)] transition-colors focus:border-[var(--ink)] focus:outline-none focus:shadow-none";

/** Quiet pill chips: only the chosen one gets an ink fill. */
export const chipBase =
  "min-h-[44px] cursor-pointer rounded-full border-0 px-4 text-[13px] transition-colors";
export const chipOn = "bg-[var(--ink)] font-medium text-[var(--ink-text)]";
export const chipOff =
  "bg-transparent text-[var(--text-2)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-1)]";

/** Quiet inline text action for secondary controls. */
export const textAction =
  "inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1 border-0 bg-transparent px-1 text-[13px] font-medium text-[var(--text-1)] transition-opacity hover:opacity-70 disabled:cursor-not-allowed disabled:opacity-40";

export function SectionHeading({ title, description }: { title: string; description: string }) {
  return (
    <div className="max-w-xl">
      <h2 className="text-[32px] leading-[36px] font-semibold tracking-[-0.035em] text-[var(--text-1)] md:text-[38px] md:leading-[42px]">
        {title}
      </h2>
      <p className="mt-2 max-w-lg text-[14px] leading-6 text-[var(--text-2)]">{description}</p>
    </div>
  );
}

export function FieldLabel({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="block text-[12px] font-medium text-[var(--text-2)]">
      {children}
    </label>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-10 shrink-0 cursor-pointer rounded-full border-0 transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        checked ? "bg-[var(--ink)]" : "bg-[var(--bg-sunken)]",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-[var(--bg-surface)] shadow-[var(--sh-tab)] transition-transform",
          checked ? "translate-x-4" : "translate-x-0",
        )}
      />
    </button>
  );
}

export function TagInput({
  label,
  tags,
  onChange,
  placeholder,
  suggestions,
  addLabel = "Add",
  disabled = false,
}: {
  label: string;
  tags: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  suggestions?: string[];
  addLabel?: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState("");

  const add = (raw?: string) => {
    const parts = (raw ?? draft)
      .split(",")
      .map((part) => part.trim().toLowerCase())
      .filter(Boolean);
    if (parts.length === 0) return;
    onChange(Array.from(new Set([...tags, ...parts])));
    setDraft("");
  };

  const remaining = (suggestions ?? []).filter((item) => !tags.includes(item));

  return (
    <div>
      {tags.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-2)] py-1 pl-3 pr-1.5 text-[12px] text-[var(--text-1)]"
            >
              {tag}
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove ${tag}`}
                  onClick={() => onChange(tags.filter((item) => item !== tag))}
                  className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-[var(--text-3)] transition-colors hover:text-[var(--text-1)]"
                >
                  <X size={11} aria-hidden="true" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      {!disabled && (
        <div className="flex items-center gap-3">
          <input
            aria-label={label}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === ",") {
                event.preventDefault();
                add();
              }
            }}
            placeholder={placeholder}
            className={cn(lineField, "h-10 min-w-0 flex-1 text-[15px]")}
          />
          <button
            type="button"
            disabled={!draft.trim()}
            onClick={() => add()}
            className={textAction}
          >
            {addLabel}
          </button>
        </div>
      )}
      {!disabled && remaining.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {remaining.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => add(item)}
              className="min-h-[32px] cursor-pointer border-0 bg-transparent px-0 text-[12px] text-[var(--text-3)] transition-colors hover:text-[var(--text-1)]"
            >
              + {item}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
