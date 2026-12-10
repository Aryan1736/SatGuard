import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

function mockHealthOk() {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(
      JSON.stringify({
        status: "ok",
        service: "satguard-inference-api",
        version: "0.1.0",
        runs_root: "artifacts/runs",
        runs_root_exists: true,
        available_runs: [],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  );
}

describe("Unified AppShell & Navigation", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders unified workspace shell on /overview with primary and secondary navigation and no starfield canvas", async () => {
    mockHealthOk();

    const { container } = render(
      <MemoryRouter initialEntries={["/overview"]}>
        <App />
      </MemoryRouter>
    );

    expect(
      container.querySelector("canvas.ts-starfield-canvas")
    ).not.toBeInTheDocument();

    const primaryNav = screen.getByRole("navigation", {
      name: /primary navigation/i,
    });
    const secondaryNav = screen.getByRole("navigation", {
      name: /secondary navigation/i,
    });

    const overviewLink = within(primaryNav).getByRole("link", {
      name: /mission overview/i,
    });
    expect(overviewLink).toHaveAttribute("aria-current", "page");
    expect(overviewLink).toHaveAttribute("href", "/overview");

    expect(
      within(primaryNav).getByRole("link", { name: /^home$/i })
    ).toHaveAttribute("href", "/");
    expect(
      within(primaryNav).getByRole("link", { name: /analyze telemetry/i })
    ).toHaveAttribute("href", "/telemetry");
    expect(
      within(primaryNav).getByRole("link", { name: /experiment runs/i })
    ).toHaveAttribute("href", "/runs");
    expect(
      within(secondaryNav).getByRole("link", { name: /demo mode/i })
    ).toHaveAttribute("href", "/demo");
    expect(
      within(secondaryNav).getByRole("link", { name: /how satguard works/i })
    ).toHaveAttribute("href", "/#telemetry-primer");

    const menuBtn = screen.getByLabelText(/open navigation menu/i);
    expect(menuBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(menuBtn);
    expect(menuBtn).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(menuBtn).toHaveAttribute("aria-expanded", "false");
  });

  it("renders matching 404 navigation label and destination on unknown routes", async () => {
    mockHealthOk();

    render(
      <MemoryRouter initialEntries={["/non-existent-route"]}>
        <App />
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", { name: /page not found/i })
    ).toBeInTheDocument();

    const overviewRecovery = screen.getByRole("link", {
      name: /return to mission overview/i,
    });
    expect(overviewRecovery).toHaveAttribute("href", "/overview");

    const homeRecovery = screen.getByRole("link", {
      name: /return to home/i,
    });
    expect(homeRecovery).toHaveAttribute("href", "/");
  });
});
