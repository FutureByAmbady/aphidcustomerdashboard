// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ImageLinks } from "./ImagePreview.jsx";

afterEach(() => {
  cleanup();
});

it("shows only View result and never renders View original", () => {
  render(
    <ImageLinks
      detection={{
        result_image_url: "https://images.invalid/result.jpg",
        original_image_url: "https://images.invalid/original.jpg",
        image_url: "https://images.invalid/original.jpg",
      }}
    />
  );

  const resultLink = screen.getByRole("link", { name: "View result" });
  expect(resultLink.getAttribute("href")).toBe("https://images.invalid/result.jpg");
  expect(screen.queryByRole("link", { name: /view original/i })).toBeNull();
  expect(screen.queryByText(/view original/i)).toBeNull();
});

it("renders nothing when result_image_url is absent even if original_image_url exists", () => {
  const { container } = render(
    <ImageLinks
      compact
      detection={{
        original_image_url: "https://images.invalid/original.jpg",
        image_url: "https://images.invalid/original.jpg",
      }}
    />
  );

  expect(container.firstChild).toBeNull();
});
