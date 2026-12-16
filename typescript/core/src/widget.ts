/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import type { AltchaGlobal, Configuration, Strings } from "altcha/types";
import { ANSWER_FIELD } from "./protocol.js";

/** The version of the ALTCHA widget the browser packages use, the one `protocol/README.md` pins. */
export const WIDGET_VERSION = "3.9.0";

/** When the widget starts solving. */
export type WidgetStart = "onload" | "onfocus" | "onsubmit" | "off";

/** The widget's labels: the texts it shows, by name. */
export type WidgetLabels = Strings;

/** How a page's widget works with the server. Shared by the framework wrappers. */
export interface WidgetOptions {
  /** The challenge endpoint, `/hashtoll/challenge` with the Spring Boot starter's defaults. */
  readonly challengeUrl: string;
  /** The form field the widget fills with the answer; {@link ANSWER_FIELD} by default, as the server's `hashtoll.field`. */
  readonly field?: string;
  /**
   * When solving starts: when the form gets focus (`"onfocus"`, the default), when the page loads, when the form is
   * submitted, or only when the user ticks the box (`"off"`).
   */
  readonly start?: WidgetStart;
  /**
   * The shortest time solving may take, in milliseconds; the widget waits out the rest. The widget counts from before
   * it requests the challenge, the server from when it issued it, in whole seconds: keep this above the server's
   * minimum time (`hashtoll.minimum-time`, 3 seconds by default) by the time a challenge request may take, or a fast
   * device's answer arrives too early and is refused. {@link DEFAULT_MINIMUM_TIME} by default.
   */
  readonly minimumTime?: number;
  /**
   * The language of the labels (`"fr"`, `"ar"`, …): one of the widget's 50 or so, or one given to {@link setLabels}.
   * The browser's by default.
   */
  readonly language?: string;
  /** Whether the challenge request sends cookies; `"same-origin"` by default. */
  readonly credentials?: RequestCredentials;
}

/**
 * The default of {@link WidgetOptions.minimumTime}: the server's default minimum time, 3 seconds, and one more for the
 * challenge request and the server's rounding to whole seconds.
 */
export const DEFAULT_MINIMUM_TIME = 4000;

/**
 * The widget's configuration for these options, to pass to the element's `configure` method. It turns off what does
 * not apply to a self-hosted proof of work: the widget only fetches challenges, solves them and fills the field; it
 * sends nothing elsewhere and verifies nothing itself.
 *
 * @param options - how the widget works with the server
 * @returns the configuration of the pinned widget
 */
export function widgetConfiguration(options: WidgetOptions): Partial<Configuration> {
  return {
    challenge: options.challengeUrl,
    name: options.field ?? ANSWER_FIELD,
    auto: options.start ?? "onfocus",
    minDuration: options.minimumTime ?? DEFAULT_MINIMUM_TIME,
    credentials: options.credentials ?? "same-origin",
    humanInteractionSignature: false,
    serverVerificationFields: false,
    verifyUrl: null,
    ...(options.language === undefined ? {} : { language: options.language }),
  };
}

/** The widget element's methods the core uses. */
interface ConfigurableWidget extends HTMLElement {
  configure(config: Partial<Configuration>): Promise<void>;
}

/**
 * Loads the pinned widget, which defines the `<altcha-widget>` element, then configures every element given.
 *
 * Call it in the browser only, after the elements exist: in a plain page, at the end of the body or on
 * `DOMContentLoaded`; with a framework, after the component is mounted. Loading twice is harmless.
 *
 * @example
 * ```html
 * <form method="post" action="/sign-up">
 *   <input name="email" type="email" required>
 *   <altcha-widget></altcha-widget>
 *   <button>Sign up</button>
 * </form>
 * <script type="module">
 *   import { setUpWidgets } from "@drmaroc/hashtoll";
 *   await setUpWidgets(document.querySelectorAll("altcha-widget"), { challengeUrl: "/hashtoll/challenge" });
 * </script>
 * ```
 *
 * @param elements - the `<altcha-widget>` elements to configure
 * @param options - how they work with the server
 */
export async function setUpWidgets(elements: Iterable<Element>, options: WidgetOptions): Promise<void> {
  await loadWidget();
  const configuration = widgetConfiguration(options);
  await Promise.all([...elements].map((element) => (element as ConfigurableWidget).configure(configuration)));
}

/**
 * Loads the pinned widget, which defines the `<altcha-widget>` element, with the labels of every language it ships.
 * In the browser only.
 *
 * @throws Error outside a browser
 */
export async function loadWidget(): Promise<void> {
  if (typeof window === "undefined" || typeof customElements === "undefined") {
    throw new Error("The hashtoll widget runs in a browser only.");
  }
  await import("altcha/i18n");
  await customElements.whenDefined("altcha-widget");
}

/**
 * Sets the widget's labels for one language, over its own (English when it has none for that language). Call it after
 * {@link loadWidget}; widgets already shown pick the labels up.
 *
 * The widget renders the `footer` label as HTML: pass only labels you wrote, never text from users or other untrusted
 * sources.
 *
 * @example
 * ```ts
 * setLabels("fr", { label: "Je ne suis pas un robot", verifying: "Vérification…", verified: "Vérifié" });
 * ```
 *
 * @param language - the language, as in {@link WidgetOptions.language}
 * @param labels - the labels to change
 * @throws Error when the widget is not loaded
 */
export function setLabels(language: string, labels: Partial<WidgetLabels>): void {
  const altcha = (globalThis as { $altcha?: AltchaGlobal }).$altcha;
  if (altcha === undefined) {
    throw new Error("Load the hashtoll widget before setting its labels.");
  }
  const current = altcha.i18n.get(language) ?? altcha.i18n.get("en") ?? {};
  altcha.i18n.set(language, { ...current, ...labels });
}
