/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hashtoll, type HashtollHandle } from "../src/index.js";

/** Stands in for the ALTCHA widget: each verify() waits until the test settles it. */
class FakeWidget extends HTMLElement {
  static last: FakeWidget | undefined;
  configuration: Record<string, unknown> = {};
  pending: { resolve: (r: { payload: string } | null) => void; reject: (e: Error) => void } | undefined;
  verifications = 0;
  resets = 0;

  connectedCallback() {
    FakeWidget.last = this;
  }

  async configure(config: Record<string, unknown>) {
    this.configuration = config;
  }

  verify() {
    this.verifications++;
    return new Promise<{ payload: string } | null>((resolve, reject) => {
      this.pending = { resolve, reject };
    });
  }

  reset() {
    this.resets++;
  }
}

vi.mock("@drmaroc/hashtoll", async (original) => ({
  ...(await original<typeof import("@drmaroc/hashtoll")>()),
  loadWidget: vi.fn(async () => {
    if (!customElements.get("altcha-widget")) customElements.define("altcha-widget", FakeWidget);
  }),
}));

const widget = () => {
  if (FakeWidget.last === undefined) throw new Error("no widget");
  return FakeWidget.last;
};

/** Waits until the widget is asked to solve, then settles that request. */
async function settle(result: { payload: string } | null | Error) {
  await waitFor(() => expect(widget().pending).toBeDefined());
  const pending = widget().pending!;
  widget().pending = undefined;
  await act(async () => (result instanceof Error ? pending.reject(result) : pending.resolve(result)));
}

beforeEach(() => {
  FakeWidget.last = undefined;
});
afterEach(cleanup);

describe("Hashtoll", () => {
  it("starts solving when shown, without any action, and reports the answer", async () => {
    const onAnswer = vi.fn();
    const onStateChange = vi.fn();
    render(<Hashtoll challengeUrl="/hashtoll/challenge" onAnswer={onAnswer} onStateChange={onStateChange} />);

    expect(screen.getByRole("status").textContent).toMatch(/Checking/);
    await settle({ payload: "the-answer" });

    expect(screen.getByRole("status").textContent).toBe("Ready to send.");
    expect(onAnswer).toHaveBeenCalledWith("the-answer");
    expect(onStateChange).toHaveBeenLastCalledWith("ready");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("configures the widget for the server, invisible, without starting on its own", async () => {
    render(<Hashtoll challengeUrl="/c" field="proof" minimumTime={5000} credentials="include" />);
    await waitFor(() => expect(widget().verifications).toBe(1));

    expect(widget().configuration).toMatchObject({
      challenge: "/c",
      name: "proof",
      minDuration: 5000,
      credentials: "include",
      auto: "off",
      display: "invisible",
      verifyUrl: null,
    });
  });

  it("offers to try again only when solving failed, and reports the error", async () => {
    const onError = vi.fn();
    render(<Hashtoll challengeUrl="/c" onError={onError} />);
    await settle(new Error("offline"));

    expect(screen.getByRole("status").textContent).toBe("The check could not be completed.");
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "offline" }));

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(widget().resets).toBe(1);
    await settle({ payload: "second" });
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("treats a widget that gives no answer as failed", async () => {
    render(<Hashtoll challengeUrl="/c" />);
    await settle(null);

    expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
  });

  it("fetches a new challenge when the answer expires", async () => {
    const onAnswer = vi.fn();
    render(<Hashtoll challengeUrl="/c" onAnswer={onAnswer} />);
    await settle({ payload: "first" });

    act(() => {
      widget().dispatchEvent(new CustomEvent("expired"));
    });
    expect(screen.getByRole("status").textContent).toBe("The check expired; checking again…");
    expect(widget().resets).toBe(1);

    await settle({ payload: "second" });
    expect(onAnswer).toHaveBeenLastCalledWith("second");
    expect(screen.getByRole("status").textContent).toBe("Ready to send.");
  });

  it("solves again when the application resets it, after a refusal", async () => {
    const ref = createRef<HashtollHandle>();
    render(<Hashtoll challengeUrl="/c" ref={ref} />);
    await settle({ payload: "used" });

    act(() => ref.current?.reset());
    expect(screen.getByRole("status").textContent).toMatch(/Checking/);
    await settle({ payload: "fresh" });
    expect(widget().verifications).toBe(2);
  });

  it("shows the application's labels and follows its direction", async () => {
    const { container } = render(
      <Hashtoll challengeUrl="/c" dir="rtl" labels={{ working: "جارٍ التحقق…", ready: "جاهز للإرسال" }} />,
    );

    expect(container.firstElementChild?.getAttribute("dir")).toBe("rtl");
    expect(screen.getByRole("status").textContent).toBe("جارٍ التحقق…");
    await settle({ payload: "a" });
    expect(screen.getByRole("status").textContent).toBe("جاهز للإرسال");
    expect(container.firstElementChild?.getAttribute("data-state")).toBe("ready");
  });

  it("announces its status politely, and has no colors of its own", () => {
    const { container } = render(<Hashtoll challengeUrl="/c" className="proof" />);

    expect(screen.getByRole("status").getAttribute("aria-live")).toBe("polite");
    expect(container.firstElementChild?.getAttribute("class")).toBe("proof");
    expect(container.innerHTML).not.toMatch(/color|background/);
  });

  it("renders only its status on the server, without the widget", () => {
    const html = renderToString(<Hashtoll challengeUrl="/c" />);

    expect(html).toContain('role="status"');
    expect(html).not.toContain("altcha-widget");
  });
});
