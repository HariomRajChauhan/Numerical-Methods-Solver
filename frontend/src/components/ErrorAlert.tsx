import { ApiError } from "../api/client";
import { ui } from "../utils/ui";
import { Icon } from "./ui/Icon";

interface ErrorAlertProps {
  error: ApiError;
  onDismiss?: () => void;
  className?: string;
}

/** Why the problem was not solved, and what to change. Never a stack trace. */
export function ErrorAlert({ error, onDismiss, className = "" }: ErrorAlertProps) {
  return (
    <div role="alert" className={`plain border border-danger p-4 ${className}`}>
      <div className="flex items-start gap-3">
        <Icon name="alert" size={19} className="mt-0.5 shrink-0 text-danger" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold text-danger">The problem was not solved</p>
          <p className="reading text-ink">{error.message}</p>
          {error.hint && <p className="text-sm text-ink-muted">{error.hint}</p>}
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss error"
            className={`${ui.btnQuiet} -mr-2 -mt-2 shrink-0`}
          >
            <Icon name="close" size={15} />
          </button>
        )}
      </div>
    </div>
  );
}
