import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useMobile } from "./useMobile";

describe("useMobile", () => {
  let listeners: Array<(e: { matches: boolean }) => void>;
  let currentMatches: boolean;

  beforeEach(() => {
    listeners = [];
    currentMatches = false;
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: currentMatches,
        media: query,
        addEventListener: (_: string, cb: (e: { matches: boolean }) => void) => {
          listeners.push(cb);
        },
        removeEventListener: (_: string, cb: (e: { matches: boolean }) => void) => {
          listeners = listeners.filter((l) => l !== cb);
        },
      })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns false when viewport is wider than 1024px", () => {
    currentMatches = false;
    const { result } = renderHook(() => useMobile());
    expect(result.current.isMobile).toBe(false);
  });

  it("returns true when viewport is 1024px or narrower", () => {
    currentMatches = true;
    const { result } = renderHook(() => useMobile());
    expect(result.current.isMobile).toBe(true);
  });

  it("updates when matchMedia fires a change event", () => {
    currentMatches = false;
    const { result } = renderHook(() => useMobile());
    expect(result.current.isMobile).toBe(false);

    act(() => {
      listeners.forEach((cb) => cb({ matches: true }));
    });
    expect(result.current.isMobile).toBe(true);
  });

  it("cleans up listener on unmount", () => {
    currentMatches = false;
    const { unmount } = renderHook(() => useMobile());
    expect(listeners.length).toBe(1);
    unmount();
    expect(listeners.length).toBe(0);
  });
});
