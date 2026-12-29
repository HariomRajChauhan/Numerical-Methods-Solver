import { useState } from "react";

import { toast } from "../store/toast";
import { copyText } from "../utils/download";
import { ui } from "../utils/ui";

interface CopyButtonProps {
  text: string;
  label?: string;
  className?: string;
}

/** Copies text to the clipboard and confirms visually for a moment. */
export function CopyButton({ text, label = "Copy", className = "" }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy(): Promise<void> {
    const ok = await copyText(text);
    if (!ok) {
      toast({
        tone: "error",
        title: "Could not copy",
        message: "Your browser blocked clipboard access.",
      });
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className={`${ui.btnGhost} ${className}`}
      aria-live="polite"
    >
      {copied ? "Copied" : label}
    </button>
  );
}
