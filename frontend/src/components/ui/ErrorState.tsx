import type { ApiError } from "../../api/client";
import { ui } from "../../utils/ui";
import { Icon } from "./Icon";

interface ErrorStateProps {
  title?: string;
  error?: ApiError;
  message?: string;
  hint?: string;
  onRetry?: () => void;
  retryLabel?: string;
  compact?: boolean;
  className?: string;
}

/** Friendly page/section error with an explicit recovery action. */
export function ErrorState({
  title = "Something went wrong",
  error,
  message,
  hint,
  onRetry,
  retryLabel = "Try again",
  compact = false,
  className = "",
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={`plain rounded-control border border-danger ${compact ? "p-3" : "p-5"} ${className}`}
    >
      <p className="flex items-start gap-2 font-semibold text-danger">
        <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
        {title}
      </p>
      <p className="mt-1 text-sm text-ink">
        {message ?? error?.message ?? "The request could not be completed."}
      </p>
      {(hint ?? error?.hint) && (
        <p className="mt-1 text-sm text-ink-muted">{hint ?? error?.hint}</p>
      )}
      {onRetry && (
        <button type="button" onClick={onRetry} className={`${ui.btn} mt-3`}>
          <Icon name="refresh" size={14} />
          {retryLabel}
        </button>
      )}
    </div>
  );
}
