import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { PrivacyPage } from "../pages/PrivacyPage";
import { site } from "../content/site";

const UNRELATED_KEY = "unrelated-app-setting";

beforeEach(() => {
  window.localStorage.clear();
  for (const key of site.storageKeys) window.localStorage.setItem(key, "stored");
  window.localStorage.setItem(UNRELATED_KEY, "keep me");
});

afterEach(() => {
  window.localStorage.clear();
});

describe("Phase B — clear my local data", () => {
  it("removes only the five audited keys and reports what was removed", () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /clear my local data/i }));

    for (const key of site.storageKeys) expect(window.localStorage.getItem(key)).toBeNull();
    expect(window.localStorage.getItem(UNRELATED_KEY)).toBe("keep me");
    expect(screen.getByRole("status")).toHaveTextContent(`Removed ${site.storageKeys.length} stored preferences`);
    for (const key of site.storageKeys) expect(screen.getByRole("status")).toHaveTextContent(key);
  });

  it("reports when there is nothing to remove", () => {
    window.localStorage.clear();
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /clear my local data/i }));

    expect(screen.getByRole("status")).toHaveTextContent("No stored preferences were found");
  });

  it("removes a subset and uses the singular wording for one key", () => {
    window.localStorage.clear();
    window.localStorage.setItem(site.storageKeys[0], "stored");
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /clear my local data/i }));

    expect(window.localStorage.getItem(site.storageKeys[0])).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Removed 1 stored preference:");
    expect(screen.getByRole("status")).not.toHaveTextContent("preferences:");
  });
});
