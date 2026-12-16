/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { Component, signal, viewChild } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadWidget } from "@drmaroc/hashtoll";
import { Hashtoll, type HashtollLabels, type HashtollState } from "./hashtoll";

/** Stands in for the ALTCHA widget: each verify() waits until the test settles it. */
class FakeWidget extends HTMLElement {
  static last: FakeWidget | undefined;
  configuration: Record<string, unknown> = {};
  pending: { resolve: (r: { payload: string } | null) => void; reject: (e: Error) => void } | undefined;
  verifications = 0;
  resets = 0;
  /** When set, configure() waits for it. */
  configuring: Promise<void> | undefined;

  connectedCallback() {
    FakeWidget.last = this;
  }

  async configure(config: Record<string, unknown>) {
    await this.configuring;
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

@Component({
  imports: [Hashtoll],
  template: `
    <hashtoll-challenge
      [challengeUrl]="challengeUrl()"
      [field]="field()"
      [minimumTime]="minimumTime()"
      [credentials]="credentials()"
      [labels]="labels()"
      [dir]="dir()"
      (answer)="answers.push($event)"
      (stateChange)="states.push($event)"
      (failure)="failures.push($event)"
    />
  `,
})
class Page {
  readonly challengeUrl = signal("/hashtoll/challenge");
  readonly field = signal("hashtoll");
  readonly minimumTime = signal(4000);
  readonly credentials = signal<RequestCredentials | undefined>(undefined);
  readonly labels = signal<Partial<HashtollLabels>>({});
  readonly dir = signal<"ltr" | "rtl" | undefined>(undefined);
  readonly answers: string[] = [];
  readonly states: HashtollState[] = [];
  readonly failures: Error[] = [];
  readonly hashtoll = viewChild.required(Hashtoll);
}

@Component({
  imports: [ReactiveFormsModule, Hashtoll],
  template: `
    <form [formGroup]="form">
      <hashtoll-challenge formControlName="hashtoll" [challengeUrl]="challengeUrl()" />
      <button [disabled]="form.invalid">Send</button>
    </form>
  `,
})
class FormPage {
  readonly challengeUrl = signal("/c");
  readonly form = new FormGroup({ hashtoll: new FormControl<string | null>(null) });
}

@Component({
  imports: [ReactiveFormsModule, Hashtoll],
  template: `
    <form [formGroup]="form">
      <hashtoll-challenge formControlName="hashtoll" challengeUrl="/c" />
    </form>
  `,
})
class OnBlurFormPage {
  readonly form = new FormGroup({ hashtoll: new FormControl<string | null>(null) }, { updateOn: "blur" });
}

const widget = () => {
  if (FakeWidget.last === undefined) throw new Error("no widget");
  return FakeWidget.last;
};

/** Waits until the widget is asked to solve, then settles that request. */
async function settle(fixture: ComponentFixture<unknown>, result: { payload: string } | null | Error) {
  await vi.waitFor(() => expect(widget().pending).toBeDefined());
  const pending = widget().pending!;
  widget().pending = undefined;
  if (result instanceof Error) pending.reject(result);
  else pending.resolve(result);
  await new Promise((resolve) => setTimeout(resolve)); // lets the component take the result
  await fixture.whenStable();
}

const status = (fixture: ComponentFixture<unknown>) =>
  (fixture.nativeElement as HTMLElement).querySelector('[role="status"]')!.textContent!.trim();
const button = (fixture: ComponentFixture<unknown>) =>
  (fixture.nativeElement as HTMLElement).querySelector("button");
const element = (fixture: ComponentFixture<unknown>) =>
  (fixture.nativeElement as HTMLElement).querySelector("hashtoll-challenge")!;

async function show<T>(type: new () => T) {
  const fixture = TestBed.createComponent(type);
  await fixture.whenStable();
  return fixture;
}

beforeEach(() => {
  FakeWidget.last = undefined;
});
afterEach(() => TestBed.resetTestingModule());

describe("Hashtoll", () => {
  it("starts solving when shown, without any action, and reports the answer", async () => {
    const fixture = await show(Page);
    expect(status(fixture)).toMatch(/Checking/);

    await settle(fixture, { payload: "the-answer" });

    expect(status(fixture)).toBe("Ready to send.");
    expect(fixture.componentInstance.answers).toEqual(["the-answer"]);
    expect(fixture.componentInstance.states.at(-1)).toBe("ready");
    expect(fixture.componentInstance.hashtoll().state()).toBe("ready");
    expect(button(fixture)).toBeNull();
  });

  it("configures the widget for the server, invisible, without starting on its own", async () => {
    const fixture = TestBed.createComponent(Page);
    fixture.componentInstance.challengeUrl.set("/c");
    fixture.componentInstance.field.set("proof");
    fixture.componentInstance.minimumTime.set(5000);
    fixture.componentInstance.credentials.set("include");
    await fixture.whenStable();
    await vi.waitFor(() => expect(widget().verifications).toBe(1));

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
    const fixture = await show(Page);
    await settle(fixture, new Error("offline"));

    expect(status(fixture)).toBe("The check could not be completed.");
    expect(fixture.componentInstance.failures).toEqual([expect.objectContaining({ message: "offline" })]);

    button(fixture)!.click();
    expect(widget().resets).toBe(1);
    await settle(fixture, { payload: "second" });
    expect(button(fixture)).toBeNull();
  });

  it("tries the whole setup again when loading the widget failed", async () => {
    vi.mocked(loadWidget).mockRejectedValueOnce(new Error("chunk not loaded"));
    const fixture = await show(Page);
    await vi.waitFor(() => expect(button(fixture)).not.toBeNull());
    expect(fixture.componentInstance.failures).toEqual([expect.objectContaining({ message: "chunk not loaded" })]);

    button(fixture)!.click();
    await fixture.whenStable();
    await settle(fixture, { payload: "after-retry" });

    expect(widget().configuration).toMatchObject({ challenge: "/hashtoll/challenge" });
    expect(fixture.componentInstance.answers).toEqual(["after-retry"]);
    expect(status(fixture)).toBe("Ready to send.");
  });

  it("treats a widget that gives no answer as failed", async () => {
    const fixture = await show(Page);
    await settle(fixture, null);

    expect(button(fixture)?.textContent?.trim()).toBe("Try again");
  });

  it("fetches a new challenge when the answer expires", async () => {
    const fixture = await show(Page);
    await settle(fixture, { payload: "first" });

    widget().dispatchEvent(new CustomEvent("expired"));
    await fixture.whenStable();
    expect(status(fixture)).toBe("The check expired; checking again…");
    expect(widget().resets).toBe(1);

    await settle(fixture, { payload: "second" });
    expect(fixture.componentInstance.answers).toEqual(["first", "second"]);
    expect(status(fixture)).toBe("Ready to send.");
  });

  it("solves again when the application resets it, after a refusal", async () => {
    const fixture = await show(Page);
    await settle(fixture, { payload: "used" });

    fixture.componentInstance.hashtoll().reset();
    await fixture.whenStable();
    expect(status(fixture)).toMatch(/Checking/);
    await settle(fixture, { payload: "fresh" });
    expect(widget().verifications).toBe(2);
  });

  it("solves again for a new challenge endpoint, dropping the answer it had", async () => {
    const fixture = await show(Page);
    await settle(fixture, { payload: "old" });

    fixture.componentInstance.challengeUrl.set("/other");
    await fixture.whenStable();
    await settle(fixture, { payload: "new" });

    expect(widget().configuration).toMatchObject({ challenge: "/other" });
    expect(fixture.componentInstance.answers).toEqual(["old", "new"]);
  });

  it("drops the answer to the previous challenge endpoint once it has a new one", async () => {
    const fixture = await show(Page);
    await vi.waitFor(() => expect(widget().pending).toBeDefined());
    const previous = widget().pending!;
    widget().pending = undefined;
    let configured!: () => void;
    widget().configuring = new Promise((resolve) => (configured = resolve));

    fixture.componentInstance.challengeUrl.set("/other");
    await fixture.whenStable();
    previous.resolve({ payload: "stale" });
    await new Promise((resolve) => setTimeout(resolve));

    expect(fixture.componentInstance.answers).toEqual([]);
    expect(status(fixture)).toMatch(/Checking/);
    configured();
    await settle(fixture, { payload: "new" });
    expect(fixture.componentInstance.answers).toEqual(["new"]);
  });

  it("shows the application's labels and follows its direction", async () => {
    const fixture = TestBed.createComponent(Page);
    fixture.componentInstance.dir.set("rtl");
    fixture.componentInstance.labels.set({ working: "جارٍ التحقق…", ready: "جاهز للإرسال" });
    await fixture.whenStable();

    expect(element(fixture).getAttribute("dir")).toBe("rtl");
    expect(status(fixture)).toBe("جارٍ التحقق…");
    await settle(fixture, { payload: "a" });
    expect(status(fixture)).toBe("جاهز للإرسال");
    expect(element(fixture).getAttribute("data-state")).toBe("ready");
  });

  it("announces its status politely, and has no colors of its own", async () => {
    const fixture = await show(Page);

    expect(fixture.nativeElement.querySelector('[role="status"]').getAttribute("aria-live")).toBe("polite");
    expect(element(fixture).getAttribute("style")).toBeNull();
    expect(element(fixture).innerHTML).not.toMatch(/color|background/);
  });

  describe("as a form control", () => {
    it("holds the answer, and is invalid until there is one", async () => {
      const fixture = await show(FormPage);
      const control = fixture.componentInstance.form.controls.hashtoll;
      expect(control.value).toBeNull();
      expect(control.errors).toEqual({ hashtoll: true });

      await settle(fixture, { payload: "the-answer" });

      expect(control.value).toBe("the-answer");
      expect(control.valid).toBe(true);
      // The answer comes from no action of the visitor.
      expect(fixture.componentInstance.form.pristine).toBe(true);
    });

    it("gives the answer at once to a control updated on blur", async () => {
      const fixture = await show(OnBlurFormPage);
      await settle(fixture, { payload: "the-answer" });

      expect(fixture.componentInstance.form.value).toEqual({ hashtoll: "the-answer" });
      expect(fixture.componentInstance.form.valid).toBe(true);
    });

    it("disables the form again when a new challenge endpoint drops the answer", async () => {
      const fixture = await show(FormPage);
      await settle(fixture, { payload: "old" });
      expect(button(fixture)!.disabled).toBe(false);

      fixture.componentInstance.challengeUrl.set("/other");
      await fixture.whenStable();

      expect(fixture.componentInstance.form.invalid).toBe(true);
      expect(button(fixture)!.disabled).toBe(true);
      await settle(fixture, { payload: "new" });
      expect(button(fixture)!.disabled).toBe(false);
    });

    it("is invalid again while it replaces an answer that expired", async () => {
      const fixture = await show(FormPage);
      const control = fixture.componentInstance.form.controls.hashtoll;
      await settle(fixture, { payload: "first" });

      widget().dispatchEvent(new CustomEvent("expired"));
      expect(control.value).toBeNull();
      expect(control.invalid).toBe(true);

      await settle(fixture, { payload: "second" });
      expect(control.value).toBe("second");
    });

    it("fetches a new challenge when the form is reset, without marking it changed", async () => {
      const fixture = await show(FormPage);
      const form = fixture.componentInstance.form;
      await settle(fixture, { payload: "sent" });

      form.reset();
      await fixture.whenStable();

      expect(form.pristine).toBe(true);
      expect(form.invalid).toBe(true);
      expect(status(fixture)).toMatch(/Checking/);
      await settle(fixture, { payload: "fresh" });
      expect(form.value).toEqual({ hashtoll: "fresh" });
      expect(form.pristine).toBe(true);
    });
  });
});
