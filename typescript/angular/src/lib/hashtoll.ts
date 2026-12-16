/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  forwardRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
} from "@angular/core";
import {
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  NgControl,
  NgModel,
  type ControlValueAccessor,
  type ValidationErrors,
  type Validator,
} from "@angular/forms";
import { ANSWER_FIELD, DEFAULT_MINIMUM_TIME, loadWidget, widgetConfiguration } from "@drmaroc/hashtoll";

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

/** The widget element's methods the component uses. */
interface Widget extends HTMLElement {
  configure(config: Record<string, unknown>): Promise<void>;
  verify(): Promise<{ payload: string } | null>;
  reset(): void;
}

const WIDGET = "altcha-widget";

const toError = (error: unknown) => (error instanceof Error ? error : new Error(String(error)));

/**
 * Proves, before a form is sent, that the browser did the work a server's challenge asks for. Put it inside the form:
 * it fetches a challenge as soon as it is shown, solves it without any action from the visitor, and gives the answer
 * to the form. When the answer expires before the form is sent, it fetches a new one.
 *
 * With Angular forms, it is a form control: its value is the answer, `null` until there is one, and it is invalid
 * (error `hashtoll`) until then. Resetting the form fetches a new challenge, since each answer is accepted once. A form
 * sent by the browser itself gets the answer in a hidden field instead.
 *
 * It shows one line of status, announced politely to screen readers, and a button only when the check failed. Its
 * texts come from `labels`; it has no colors of its own: style it through its element, which carries `data-state`.
 *
 * The widget is created in the browser only, after the first render: with server-side rendering, the server renders
 * the status line and hydration keeps it.
 *
 * @example
 * ```ts
 * @Component({
 *   imports: [ReactiveFormsModule, Hashtoll],
 *   template: `
 *     <form [formGroup]="form" (ngSubmit)="send()">
 *       <input formControlName="email" type="email" />
 *       <hashtoll-challenge formControlName="hashtoll" challengeUrl="/hashtoll/challenge" />
 *       <button [disabled]="form.invalid">Sign up</button>
 *     </form>
 *   `,
 * })
 * export class SignUp {
 *   readonly form = new FormGroup({
 *     email: new FormControl("", { nonNullable: true, validators: Validators.required }),
 *     hashtoll: new FormControl<string | null>(null),
 *   });
 * }
 * ```
 */
@Component({
  selector: "hashtoll-challenge",
  exportAs: "hashtoll",
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => Hashtoll), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => Hashtoll), multi: true },
  ],
  host: {
    "[attr.dir]": "dir() ?? null",
    "[attr.data-state]": "state()",
  },
  template: `
    <span role="status" aria-live="polite">{{ text() }}</span>
    @if (state() === "failed") {
      <button type="button" (click)="reset()">{{ texts().retry }}</button>
    }
  `,
})
export class Hashtoll implements ControlValueAccessor, Validator {
  /** The server's challenge endpoint, `/hashtoll/challenge` with the Spring Boot starter's defaults. */
  readonly challengeUrl = input.required<string>();
  /** The hidden field the answer goes in, for a form the browser sends; `hashtoll`, as the server's `hashtoll.field`. */
  readonly field = input(ANSWER_FIELD);
  /**
   * The shortest solving time, in milliseconds: above the server's minimum time by the time a challenge request may
   * take. 4000 by default, for the server's default of 3 seconds.
   */
  readonly minimumTime = input(DEFAULT_MINIMUM_TIME);
  /** Whether the challenge request sends cookies; `"same-origin"` by default. */
  readonly credentials = input<RequestCredentials>();
  /** The texts, in the page's language; English by default. */
  readonly labels = input<Partial<HashtollLabels>>({});
  /** The text direction; inherited from the page by default. */
  readonly dir = input<"ltr" | "rtl" | "auto">();

  /** Each new answer: to send it in a header with `withAnswer`, for a request the page builds. */
  readonly answer = output<string>();
  /** Each change of state: to show something else while `working`, for example. */
  readonly stateChange = output<HashtollState>();
  /** Why fetching or solving failed, for logs; the visitor sees the `failed` label. */
  readonly failure = output<Error>();

  private readonly current = signal<HashtollState>("working");
  /** Where the check stands. */
  readonly state = this.current.asReadonly();

  /** The labels, with the English defaults for those not given. */
  protected readonly texts = computed(() => ({ ...DEFAULT_LABELS, ...this.labels() }));
  /** The status line. */
  protected readonly text = computed(() => this.texts()[this.current()]);

  private readonly widget = signal<Widget | undefined>(undefined);
  /** Bumped to load and configure the widget again, when that failed. */
  private readonly attempt = signal(0);
  /** Whether the widget is loaded and configured for the current inputs. */
  private configured = false;
  private readonly injector = inject(Injector);
  /** The answer the form holds, `null` until there is one. */
  private value: string | null = null;
  /** Counts the solving runs: the result of one that was replaced is dropped. */
  private run = 0;
  private destroyed = false;
  private onChange: (value: string | null) => void = () => {};

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const document = inject(DOCUMENT);
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));

    // In the browser only: afterNextRender never runs on the server.
    afterNextRender(() => {
      const element = document.createElement(WIDGET) as Widget;
      host.prepend(element);
      this.widget.set(element);
    });

    effect((onCleanup) => {
      const element = this.widget();
      if (element === undefined) return;
      this.attempt();
      const credentials = this.credentials();
      const configuration = {
        ...widgetConfiguration({
          challengeUrl: this.challengeUrl(),
          field: this.field(),
          minimumTime: this.minimumTime(),
          start: "off",
          ...(credentials ? { credentials } : {}),
        }),
        display: "invisible",
        hideFooter: true,
        hideLogo: true,
      };
      let cancelled = false;
      const onExpired = () => this.restart("expired");
      element.addEventListener("expired", onExpired);
      onCleanup(() => {
        cancelled = true;
        element.removeEventListener("expired", onExpired);
      });
      untracked(() => {
        this.run++; // drops the result of a run under the previous configuration
        this.configured = false;
      });
      // After change detection: the form's validity changes, and the page was checked already.
      queueMicrotask(async () => {
        if (cancelled || this.destroyed) return;
        this.clear(true);
        this.change("working");
        try {
          await loadWidget();
          if (cancelled) return;
          await element.configure(configuration);
          if (cancelled) return;
          this.configured = true;
          await this.solve("working");
        } catch (error) {
          if (!cancelled && !this.destroyed) this.fail(error);
        }
      });
    });
  }

  /**
   * Fetches a new challenge and solves it. Call it after the server refused the form, or after a form was sent and
   * stays on the page: each answer is accepted once. Resetting the form control does the same.
   */
  reset(): void {
    this.restart("working");
  }

  /** @internal Takes the form's value: an empty one, after the form was reset, asks for a new answer. */
  writeValue(value: unknown): void {
    if ((value === null || value === undefined || value === "") && this.value !== null) {
      this.clear(false);
      this.restart("working");
    }
  }

  /** @internal */
  registerOnChange(onChange: (value: string | null) => void): void {
    this.onChange = onChange;
  }

  /** @internal */
  registerOnTouched(): void {}

  /** @internal Invalid, with the error `hashtoll`, until there is an answer. */
  validate(): ValidationErrors | null {
    return this.value === null ? { hashtoll: true } : null;
  }

  /** Drops the answer, and tells the form when it held one. */
  private clear(notify: boolean): void {
    if (this.value === null) return;
    this.value = null;
    if (notify) this.publish(null);
  }

  /**
   * Gives the form the value. A reactive form's control takes it directly: the answer comes from no action of the
   * visitor, so the form stays pristine, and the control takes it at once whatever its `updateOn`. `ngModel` takes it
   * as a change from the view, which its model follows.
   */
  private publish(value: string | null): void {
    const directive = this.injector.get(NgControl, null, { self: true, optional: true });
    const control = directive?.control;
    if (control && !(directive instanceof NgModel)) {
      control.setValue(value, { emitModelToViewChange: false });
    } else {
      this.onChange(value);
    }
  }

  private restart(during: "working" | "expired"): void {
    const element = this.widget();
    if (element === undefined) return;
    if (!this.configured) {
      // Loading or configuring the widget failed: start over from there.
      this.attempt.update((attempt) => attempt + 1);
      return;
    }
    this.clear(true);
    element.reset();
    void this.solve(during);
  }

  /** Solves a new challenge, showing `working`, or `expired` when the last answer expired. */
  private async solve(during: "working" | "expired"): Promise<void> {
    const element = this.widget();
    if (element === undefined) return;
    const run = ++this.run;
    this.change(during);
    try {
      const result = await element.verify();
      if (run !== this.run || this.destroyed) return;
      if (result === null) {
        throw new Error("The challenge could not be solved.");
      }
      this.value = result.payload;
      this.publish(result.payload);
      this.answer.emit(result.payload);
      this.change("ready");
    } catch (error) {
      if (run !== this.run || this.destroyed) return;
      this.fail(error);
    }
  }

  private fail(error: unknown): void {
    this.failure.emit(toError(error));
    this.change("failed");
  }

  private change(next: HashtollState): void {
    if (this.current() === next) return;
    this.current.set(next);
    this.stateChange.emit(next);
  }
}
