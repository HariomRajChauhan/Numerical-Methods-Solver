import { useEffect } from "react";

import { useCatalogStore } from "../store/catalog";
import { useBackendConnectionStore } from "../store/connection";

/** Loads the methods when the app starts, and again when the server answers after all. */
export function useCatalog(): void {
  const load = useCatalogStore((state) => state.load);
  const connected = useBackendConnectionStore((state) => state.status === "ready");
  useEffect(() => {
    void load();
  }, [load, connected]);
}
