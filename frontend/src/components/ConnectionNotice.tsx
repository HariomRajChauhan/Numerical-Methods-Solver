import { retryBackendConnection, useBackendConnectionStore } from "../store/connection";
import { ui } from "../utils/ui";

/** Says in the answer's place why nothing can be solved right now. */
export function ConnectionNotice() {
  const status = useBackendConnectionStore((state) => state.status);
  if (status === "waking") {
    return (
      <p role="status" className="mb-3 font-semibold text-warning">
        Starting the solver. This can take a minute. Your inputs are safe.
      </p>
    );
  }
  if (status === "offline") {
    return (
      <p role="status" className="mb-3 font-semibold text-warning">
        You are offline. Connect to the internet to solve. Your inputs are safe.
      </p>
    );
  }
  if (status !== "error") return null;
  return (
    <div role="status" className="mb-3 space-y-2">
      <p className="font-semibold text-danger">
        The solver cannot be reached. Your inputs are safe.
      </p>
      <button type="button" onClick={() => void retryBackendConnection()} className={ui.btn}>
        Try again
      </button>
    </div>
  );
}
