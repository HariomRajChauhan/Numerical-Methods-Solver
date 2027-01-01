import { type ReactNode, useEffect, useRef } from "react";

import { ui } from "../../utils/ui";
import { Icon } from "./Icon";

interface FullScreenProps {
  title: string;
  label: string;
  /** Buttons beside Close. */
  actions?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}

/** A dialog as large as the screen, for a graph or a flowchart. Escape closes it. */
export function FullScreen({ title, label, actions, onClose, children }: FullScreenProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal?.();
  }, []);

  return (
    <dialog ref={ref} aria-label={label} onClose={onClose} className="full-screen no-print">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="font-serif text-xl font-bold text-ink">{title}</h2>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          <button type="button" onClick={() => ref.current?.close()} className={ui.btn}>
            <Icon name="close" size={15} />
            Close
          </button>
        </div>
      </div>
      {children}
    </dialog>
  );
}
