// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ScheduleNotice from "./ScheduleNotice.jsx";
import App from "./App.jsx";

vi.mock("./StickySheet.jsx", () => ({ default: () => null }));
vi.mock("./WindHistory.jsx", () => ({ default: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("displays the capture schedule update details, weather icon, and dismiss control", () => {
  const { container } = render(<ScheduleNotice />);

  expect(screen.getByRole("heading", { name: "Capture Schedule Updated" })).toBeTruthy();
  expect(
    screen.getByText(
      /Due to morning fog conditions affecting image quality, the daily image capture schedule has been shifted from 2:00 AM to after 12:00 PM\. This change helps improve image clarity and insect detection accuracy\./
    )
  ).toBeTruthy();
  expect(screen.getByText("5 December 2026")).toBeTruthy();
  expect(screen.getByText("Previous schedule")).toBeTruthy();
  expect(screen.getByText("2:00 AM")).toBeTruthy();
  expect(screen.getByText("Updated schedule")).toBeTruthy();
  expect(screen.getByText("After 12:00 PM")).toBeTruthy();
  expect(container.querySelector(".schedule-notice-icon")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: /dismiss/i }));
  expect(screen.queryByRole("heading", { name: "Capture Schedule Updated" })).toBeNull();
});

it("renders the schedule notification at the top of the dashboard above monitoring overview", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(
        JSON.stringify({
          recent_detections: [],
          kpis: { activity: { percentage: null } },
          timezone: "Asia/Kolkata",
        })
      )
    )
  );

  render(<App />);

  const notice = await screen.findByRole("region", { name: "Capture Schedule Updated" });
  const overviewHeading = await screen.findByRole("heading", { name: "Trap activity at a glance" });
  const positionMask = notice.compareDocumentPosition(overviewHeading);
  expect(positionMask & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
