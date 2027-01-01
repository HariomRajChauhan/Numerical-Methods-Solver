import { useEffect, useState } from "react";

import { type ToastMessage, useToastStore } from "../store/toast";
import { Icon, type IconName } from "./ui/Icon";

const TONE: Record<
  ToastMessage["tone"],
  { icon: IconName; label: string; border: string; text: string }
> = {
  success: {
    icon: "check",
    label: "Success",
    border: "border-success",
    text: "text-success",
  },
  error: {
    icon: "alert",
    label: "Error",
    border: "border-danger",
    text: "text-danger",
  },
  info: {
    icon: "info",
    label: "Information",
    border: "border-info",
    text: "text-info",
  },
};

/** Global, polite toast region mounted once by the app shell. */
export function Toaster() {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);

  return (
    <div
      role="region"
      className="no-print pointer-events-none fixed inset-x-4 bottom-20 z-[80] flex flex-col items-end gap-2 sm:left-auto sm:right-5 sm:bottom-5 sm:w-[23rem]"
      aria-label="Notifications"
    >
      {toasts.map((item) => (
        <ToastItem key={item.id} toast={item} onDismiss={dismiss} />
      ))}
    </div>
  );
}

function ToastItem({
  toast,
  onDismiss,
}: {
  toast: ToastMessage;
  onDismiss: (id: number) => void;
}) {
  const [leaving, setLeaving] = useState(false);
  const [paused, setPaused] = useState(false);
  const tone = TONE[toast.tone];

  useEffect(() => {
    if (paused || leaving) return;
    const timer = window.setTimeout(() => setLeaving(true), toast.duration);
    return () => window.clearTimeout(timer);
  }, [paused, leaving, toast.duration]);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => onDismiss(toast.id), 180);
    return () => window.clearTimeout(timer);
  }, [leaving, onDismiss, toast.id]);

  return (
    <div
      role={toast.tone === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`animate-toast-in pointer-events-auto w-full rounded-control border bg-surface p-3.5 shadow-popover ${tone.border} ${
        leaving ? "animate-toast-out" : ""
      }`}
    >
      <div className="flex items-start gap-2.5">
        <span role="img" aria-label={tone.label} className={`mt-0.5 shrink-0 ${tone.text}`}>
          <Icon name={tone.icon} size={16} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">{toast.title}</p>
          {toast.message && (
            <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{toast.message}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setLeaving(true)}
          aria-label="Dismiss notification"
          className="rounded-control p-1.5 text-ink-subtle transition duration-150 hover:bg-surface-muted hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Icon name="close" size={13} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
