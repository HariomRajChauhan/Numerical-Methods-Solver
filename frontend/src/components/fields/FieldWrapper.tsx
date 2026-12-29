import type { ReactNode } from "react";

import type { InputField } from "../../types/api";
import { ui } from "../../utils/ui";

interface FieldWrapperProps {
  field: InputField;
  error?: string;
  children: ReactNode;
  /** Extra element shown right below the control (e.g. a live preview). */
  preview?: ReactNode;
  /** A small button at the end of the label's line. */
  action?: ReactNode;
}

/** Shared label / help / error chrome for every input field. */
export function FieldWrapper({ field, error, children, preview, action }: FieldWrapperProps) {
  const helpId = `${field.key}-help`;
  const errorId = `${field.key}-error`;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={field.key} className={ui.label}>
          {field.label}
        </label>
        {action}
      </div>
      <div className="mt-1.5">{children}</div>
      <div>
        {preview}
        {error && (
          <p id={errorId} role="alert" className={ui.error}>
            {error}
          </p>
        )}
        {field.help && (
          <p id={helpId} className={ui.help}>
            {field.help}
          </p>
        )}
      </div>
    </div>
  );
}
