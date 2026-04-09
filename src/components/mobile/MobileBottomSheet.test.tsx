import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MobileBottomSheet } from "./MobileBottomSheet";

describe("MobileBottomSheet", () => {
  it("renders children when open", () => {
    render(
      <MobileBottomSheet open onClose={vi.fn()}>
        <p>Sheet content</p>
      </MobileBottomSheet>,
    );
    expect(screen.getByText("Sheet content")).toBeInTheDocument();
  });

  it("does not render children when closed", () => {
    render(
      <MobileBottomSheet open={false} onClose={vi.fn()}>
        <p>Sheet content</p>
      </MobileBottomSheet>,
    );
    expect(screen.queryByText("Sheet content")).not.toBeInTheDocument();
  });

  it("calls onClose when backdrop is clicked", () => {
    const onClose = vi.fn();
    render(
      <MobileBottomSheet open onClose={onClose}>
        <p>Sheet content</p>
      </MobileBottomSheet>,
    );
    fireEvent.click(screen.getByTestId("bottom-sheet-backdrop"));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("renders with a drag handle", () => {
    render(
      <MobileBottomSheet open onClose={vi.fn()}>
        <p>Content</p>
      </MobileBottomSheet>,
    );
    expect(screen.getByTestId("drag-handle")).toBeInTheDocument();
  });

  it("renders title when provided", () => {
    render(
      <MobileBottomSheet open onClose={vi.fn()} title="Filter">
        <p>Content</p>
      </MobileBottomSheet>,
    );
    expect(screen.getByText("Filter")).toBeInTheDocument();
  });

  it("respects maxHeight prop", () => {
    render(
      <MobileBottomSheet open onClose={vi.fn()} maxHeight="60dvh">
        <p>Content</p>
      </MobileBottomSheet>,
    );
    const sheet = screen.getByTestId("bottom-sheet-panel");
    expect(sheet.style.maxHeight).toBe("60dvh");
  });
});
