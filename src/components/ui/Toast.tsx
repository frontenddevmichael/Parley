import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

type ToastItem = {
  id: number;
  message: string;
  undo?: () => void;
};

type ToastContextValue = {
  toast: (message: string, options?: { undo?: () => void }) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setItems((list) => list.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, options?: { undo?: () => void }) => {
      const id = nextId++;
      setItems((list) => [...list.slice(-2), { id, message, undo: options?.undo }]);
      window.setTimeout(() => dismiss(id), 5000);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4 md:bottom-8"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role="status"
            className="pointer-events-auto flex items-center gap-3 rounded-[var(--r-md)] bg-[var(--ink)] px-4 py-2.5 text-[14px] text-[var(--ink-text)] shadow-[var(--sh-2)]"
          >
            <span>{item.message}</span>
            {item.undo && (
              <button
                type="button"
                onClick={() => {
                  item.undo?.();
                  dismiss(item.id);
                }}
                className="cursor-pointer border-0 bg-transparent font-medium underline underline-offset-2"
                style={{ color: "inherit" }}
              >
                Undo
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const value = useContext(ToastContext);
  if (!value) throw new Error("useToast must be used inside ToastProvider");
  return value;
}
