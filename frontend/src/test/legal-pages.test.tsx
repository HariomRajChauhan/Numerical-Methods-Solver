import { readFileSync } from "node:fs";
import path from "node:path";

import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DisclaimerPage } from "../pages/DisclaimerPage";
import { LicensesPage } from "../pages/LicensesPage";
import { PrivacyPage } from "../pages/PrivacyPage";
import { TermsPage } from "../pages/TermsPage";
import { site } from "../content/site";

const notices = JSON.parse(
  readFileSync(path.join(process.cwd(), "public/third-party-notices.json"), "utf8"),
);

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const renderPage = (element: React.ReactElement) => render(<MemoryRouter>{element}</MemoryRouter>);

describe("Phase B — legal pages", () => {
  it("shows an explicit Last updated date on every legal route", () => {
    for (const [name, element, title] of [
      ["terms", <TermsPage />, site.legal.terms.title],
      ["privacy", <PrivacyPage />, site.legal.privacy.title],
      ["disclaimer", <DisclaimerPage />, site.legal.disclaimer.title],
      ["licenses", <LicensesPage />, site.legal.licenses.title],
    ] as const) {
      const view = renderPage(element);
      expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
      expect(screen.getByText(/Last updated:/)).toHaveTextContent(site.buildDate);
      expect(screen.getByText(/drafting aid, not legal advice/)).toBeInTheDocument();
      expect(document.title).toContain(title);
      view.unmount();
      expect(name).toBeTruthy();
    }
  });

  it("renders the owner-supplied governing law and contact terms", () => {
    renderPage(<TermsPage />);
    expect(screen.getByText(/Laws of Nepal/)).toBeInTheDocument();
    expect(screen.getByText(/Questions about these terms/)).toBeInTheDocument();
    expect(screen.getByText(/No permission is granted/)).toBeInTheDocument();
  });

  it("lists exactly the audited storage keys on the privacy page", () => {
    renderPage(<PrivacyPage />);
    for (const key of site.storageKeys) expect(screen.getByText(key)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /clear my local data/i })).toBeInTheDocument();
    expect(screen.getByText(/Your choices are kept in localStorage/)).toBeInTheDocument();
    expect(screen.getByText(/No sessionStorage, IndexedDB or cookies are written/)).toBeInTheDocument();
  });

  it("states that ENSH 252 / IOE naming is not an affiliation claim", () => {
    renderPage(<DisclaimerPage />);
    expect(screen.getByText(/independent student project/)).toBeInTheDocument();
    expect(screen.getByText(/do not imply endorsement or affiliation/)).toBeInTheDocument();
  });

  it("loads and renders the generated notices on the licenses page", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => notices,
    });
    vi.stubGlobal("fetch", fetchMock);

    renderPage(<LicensesPage />);
    await waitFor(() => expect(screen.getByText("Components in the browser bundle")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(site.license.noticeJsonPath, expect.anything());
    expect(screen.getByText(new RegExp(`${notices.browserPackages.length} npm packages`))).toBeInTheDocument();
    expect(screen.getByText(/Andada Pro Regular/)).toBeInTheDocument();
    for (const font of notices.shippedFonts) {
      expect(font.copyright).toMatch(/^Copyright /);
      expect(screen.getByText(font.name).closest("li")).toHaveTextContent(font.copyright);
    }
    expect(screen.getByRole("heading", { name: /Backend runtime components/ })).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`${notices.backend.runtimePackageCount} packages resolved`))).toBeInTheDocument();
    expect(screen.getByText("@babel/runtime")).toBeInTheDocument();
  });

  it("shows an actionable error if the notices file cannot be fetched", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    renderPage(<LicensesPage />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("HTTP 404"));
    expect(screen.getByRole("link", { name: site.license.noticeTextPath })).toBeInTheDocument();
  });
});
