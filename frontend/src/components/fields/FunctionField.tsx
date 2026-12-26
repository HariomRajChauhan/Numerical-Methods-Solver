import { useRef } from "react";

import { useExpressionLatex } from "../../hooks/useExpressionLatex";
import type { InputField } from "../../types/api";
import { ui } from "../../utils/ui";
import { LatexView } from "../LatexView";
import { Icon } from "../ui/Icon";
import { FieldWrapper } from "./FieldWrapper";
import { KeypadToggle, MathKeypad } from "./MathKeypad";
import { useKeypadInput } from "./useKeypadInput";

interface FunctionFieldProps {
  field: InputField;
  value: unknown;
  onChange: (value: unknown) => void;
  error?: string;
  /** Variables the method allows (used when the field has no single variable). */
  variables?: string[];
}

/**
 * Expression input with a live KaTeX preview and an optional on-screen keypad.
 * mathjs is used ONLY for client-side preview/validation; the backend parser
 * remains the single source of truth for what is accepted.
 */
export function FunctionField({ field, value, onChange, error, variables }: FunctionFieldProps) {
  const text = String(value ?? "");
  // ``variable`` may list several names separated by commas (e.g. "x, y" for an
  // ODE right-hand side); a single name is the common case.
  const fieldVariables = field.variable
    ? field.variable.split(/[,\s]+/).filter(Boolean)
    : [];
  const variable = fieldVariables[0] ?? "x";
  const keypadVariables = fieldVariables.length > 0 ? fieldVariables : (variables ?? []);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const keypad = useKeypadInput(inputRef, text, (next) => onChange(next));

  const preview = useExpressionLatex(text);

  return (
    <FieldWrapper
      field={field}
      error={error}
      preview={
        <div className="min-h-7">
          {preview.latex && (
            <div className="overflow-x-auto px-1 py-1 text-base">
              <LatexView latex={preview.latex} />
            </div>
          )}
          {preview.error && (
            <p className="flex items-start gap-1.5 text-xs text-warning">
              <Icon name="alert" size={13} className="mt-0.5 shrink-0" />
              <span>
                Preview unavailable: {preview.error} (the solver will validate it too)
              </span>
            </p>
          )}
        </div>
      }
    >
      <input
        ref={inputRef}
        id={field.key}
        type="text"
        spellCheck={false}
        autoComplete="off"
        value={text}
        placeholder={field.placeholder || `e.g. ${variable}^3 - ${variable} - 1`}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={field.help ? `${field.key}-help` : undefined}
        className={`${ui.input} font-mono ${error ? ui.inputError : ""}`}
      />
      <div className="mt-1">
        <KeypadToggle open={keypad.show} onToggle={keypad.toggle} />
      </div>
      {keypad.show && (
        <MathKeypad variables={keypadVariables} onAction={keypad.handleAction} />
      )}
    </FieldWrapper>
  );
}
