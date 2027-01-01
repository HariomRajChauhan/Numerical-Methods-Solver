import { useState } from "react";

import { api, ApiError, type ExportFormat } from "../api/client";
import {
  retryBackendConnection,
  useBackendConnectionStore,
} from "../store/connection";
import { toast } from "../store/toast";
import { downloadBlob } from "../utils/download";
import { ui } from "../utils/ui";
import { Icon } from "./ui/Icon";

interface ExportButtonsProps {
  methodId: string;
  inputs: Record<string, unknown>;
  /** Hide the repeated "Export" label when embedded in a toolbar. */
  compact?: boolean;
}

const FORMATS: ExportFormat[] = ["pdf", "csv"];

/** Download the solved problem as a server-rendered PDF or CSV report. */
export function ExportButtons({ methodId, inputs, compact = false }: ExportButtonsProps) {
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleExport(format: ExportFormat): Promise<void> {
    const connection = useBackendConnectionStore.getState().status;
    if (connection !== "ready") {
      const starting = connection === "checking" || connection === "waking";
      if (starting) {
        toast({
          tone: "info",
          title: "Solver is starting",
          message: "The solver is still starting. Please try again in a moment.",
        });
        return;
      }
      if (connection === "offline") {
        toast({
          tone: "info",
          title: "You are offline",
          message: "Connect to the internet to download the report.",
        });
        return;
      }
      const message = "Reconnecting to the solver. Please try again shortly.";
      setError(message);
      void retryBackendConnection();
      toast({
        tone: "error",
        title: "Solver offline",
        message,
      });
      return;
    }

    setBusy(format);
    setError(null);
    try {
      const blob = await api.exportReport(methodId, inputs, format);
      downloadBlob(`nms_${methodId}.${format}`, blob);
      toast({
        tone: "success",
        title: `${format.toUpperCase()} report downloaded`,
        message: "The export includes the inputs, answer and working.",
        duration: 3200,
      });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Export failed. Please try again.";
      setError(message);
      toast({ tone: "error", title: "Export failed", message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={compact ? "contents" : "flex flex-wrap items-center gap-1.5"}>
      {!compact && (
        <span className="hidden items-center gap-1 text-2xs font-medium text-ink-muted sm:inline-flex">
          Export
        </span>
      )}
      {FORMATS.map((format) => (
        <button
          key={format}
          type="button"
          disabled={busy !== null}
          onClick={() => void handleExport(format)}
          aria-label={`Download ${format.toUpperCase()} report`}
          className={compact ? ui.btnQuiet : ui.btn}
        >
          {busy === format && <Icon name="loader" size={13} className="animate-spin" />}
          {format.toUpperCase()}
        </button>
      ))}
      {error && <span className="text-2xs font-medium text-danger">{error}</span>}
    </div>
  );
}
