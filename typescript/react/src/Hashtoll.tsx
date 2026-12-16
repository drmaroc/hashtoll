/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
"use client";

import {
  ANSWER_FIELD,
  DEFAULT_MINIMUM_TIME,
  loadWidget,
  widgetConfiguration,
} from "@drmaroc/hashtoll";
import {
  createElement,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from "react";

/**
 * Where the check stands:
 *
 * - `working`: fetching a challenge and solving it;
 * - `ready`: the answer is in the form, which may be sent;
 * - `failed`: the challenge could not be fetched or solved; the visitor may try again;
 * - `expired`: the answer expired before the form was sent; a new challenge is being fetched.
 */
export type HashtollState = "working" | "ready" | "failed" | "expired";

/** The texts the component shows. Each defaults to English; pass them in the page's language. */
export interface HashtollLabels {
  /** While fetching and solving. */
  readonly working: string;
  /** Once the answer is in the form. */
  readonly ready: string;
  /** When fetching or solving failed. */
  readonly failed: string;
  /** While fetching a new challenge after the last one expired. */
  readonly expired: string;
  /** The button shown when the check failed. */
  readonly retry: string;
}

/** The English texts {@link HashtollLabels} defaults to. */
export const DEFAULT_LABELS: HashtollLabels = {
  working: "Checking that this form is sent by a person…",
  ready: "Ready to send.",
  failed: "The check could not be completed.",
  expired: "The check expired; checking again…",
  retry: "Try again",
};

/** What the application can do with the component through its `ref`. */
export interface HashtollHandle {
  /**
   * Fetches a new challenge and solves it. Call it after the server refused the form, or after a form was sent and
   * stays on the page: each answer is accepted once.
   */
  reset(): void;
}

/** Props of {@link Hashtoll}. */
export interface HashtollProps {
  /** The server's challenge endpoint, `/hashtoll/challenge` with the Spring Boot starter's defaults. */
  readonly challengeUrl: string;
  /** The form field the answer goes in; `hashtoll` by default, as the server's `hashtoll.field`. */
  readonly field?: string;
  /**
   * The shortest solving time, in milliseconds: above the server's minimum time by the time a challenge request may
   * take. 4000 by default, for the server's default of 3 seconds.
   */
  readonly minimumTime?: number;
  /** Whether the challenge request sends cookies; `"same-origin"` by default. */
  readonly credentials?: RequestCredentials;
  /** The texts, in the page's language; English by default. */
  readonly labels?: Partial<HashtollLabels>;
  /** The text direction; inherited from the page by default. */
  readonly dir?: "ltr" | "rtl" | "auto";
  /** A class for the component's element, which carries `data-state` for styling. */
  readonly className?: string;
  /** Inline style for the component's element. */
  readonly style?: CSSProperties;
  /** Called with each new answer: to send it in a header with `withAnswer`, for a request the page builds. */
  readonly onAnswer?: (answer: string) => void;
  /** Called when the state changes: to enable the form's submit button only when `ready`, for example. */
  readonly onStateChange?: (state: HashtollState) => void;
  /** Called when fetching or solving fails. The error is for logs; show the `failed` label to the visitor. */
  readonly onError?: (error: Error) => void;
  /** Gives the application {@link HashtollHandle.reset}. */
  readonly ref?: Ref<HashtollHandle>;
}

/** The widget element's methods the component uses. */
interface Widget extends HTMLElement {
  configure(config: Record<string, unknown>): Promise<void>;
  verify(): Promise<{ payload: string } | null>;
  reset(): void;
}

const WIDGET = "altcha-widget";

/**
 * Proves, before a form is sent, that the browser did the work a server's challenge asks for. Put it inside the form:
 * it fetches a challenge as soon as it is shown, solves it without any action from the visitor, and puts the answer
 * in a hidden field of the form. When the answer expires before the form is sent, it fetches a new one.
 *
 * It shows one line of status, announced politely to screen readers, and a button only when the check failed. Its
 * texts come from `labels`; it has no colors of its own: style it through `className` and its `data-state`.
 *
 * The widget is rendered in the browser only, after the component is mounted; on the server the component renders its
 * status line.
 *
 * @example
 * ```tsx
 * "use client";
 * const [state, setState] = useState<HashtollState>("working");
 * <form action="/sign-up" method="post">
 *   <input name="email" type="email" required />
 *   <Hashtoll challengeUrl="/hashtoll/challenge" onStateChange={setState} />
 *   <button disabled={state !== "ready"}>Sign up</button>
 * </form>
 * ```
 */
export function Hashtoll(props: HashtollProps) {
  const { challengeUrl, field = ANSWER_FIELD, minimumTime = DEFAULT_MINIMUM_TIME, credentials, dir, className, style } =
    props;
  const labels = { ...DEFAULT_LABELS, ...props.labels };
  const [mounted, setMounted] = useState(false);
  const [state, setState] = useState<HashtollState>("working");
  const widget = useRef<Widget>(null);
  const callbacks = useRef(props);
  callbacks.current = props;

  const change = useCallback((next: HashtollState) => {
    setState(next);
    callbacks.current.onStateChange?.(next);
  }, []);

  /** Solves a new challenge, showing `working`, or `expired` when the last answer expired. */
  const solve = useCallback(async (during: "working" | "expired" = "working") => {
    const element = widget.current;
    if (element === null) return;
    change(during);
    try {
      const result = await element.verify();
      if (widget.current !== element) return; // unmounted or replaced meanwhile
      if (result === null) {
        throw new Error("The challenge could not be solved.");
      }
      callbacks.current.onAnswer?.(result.payload);
      change("ready");
    } catch (error) {
      if (widget.current !== element) return;
      callbacks.current.onError?.(error instanceof Error ? error : new Error(String(error)));
      change("failed");
    }
  }, [change]);

  const restart = useCallback((during: "working" | "expired" = "working") => {
    widget.current?.reset();
    void solve(during);
  }, [solve]);

  useImperativeHandle(props.ref, () => ({ reset: () => restart() }), [restart]);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    const element = widget.current;
    if (!mounted || element === null) return;
    let cancelled = false;
    const onExpired = () => restart("expired");
    element.addEventListener("expired", onExpired);
    (async () => {
      try {
        await loadWidget();
        if (cancelled) return;
        await element.configure({
          ...widgetConfiguration({ challengeUrl, field, minimumTime, start: "off", ...(credentials ? { credentials } : {}) }),
          display: "invisible",
          hideFooter: true,
          hideLogo: true,
        });
        if (!cancelled) await solve();
      } catch (error) {
        if (cancelled) return;
        callbacks.current.onError?.(error instanceof Error ? error : new Error(String(error)));
        change("failed");
      }
    })();
    return () => {
      cancelled = true;
      element.removeEventListener("expired", onExpired);
    };
  }, [mounted, challengeUrl, field, minimumTime, credentials, change, restart, solve]);

  return (
    <div className={className} style={style} dir={dir} data-state={state}>
      {mounted && createElement(WIDGET, { ref: widget })}
      <span role="status" aria-live="polite">
        {labels[state]}
      </span>
      {state === "failed" && (
        <button type="button" onClick={() => restart()}>
          {labels.retry}
        </button>
      )}
    </div>
  );
}
