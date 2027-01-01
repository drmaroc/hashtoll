<!-- package-only -->
<p align="center">
  <img src="https://raw.githubusercontent.com/drmaroc/hashtoll/master/assets/logo.svg" alt="" width="96" height="96">
</p>

<h1 align="center">@drmaroc/hashtoll-angular</h1>

<p align="center">
  Proof of work for Angular forms.<br>
  No puzzle for the visitor, no third party, no cookie, nothing personal stored.
</p>

<p align="center">
  <a href="https://drmaroc.github.io/hashtoll/docs/angular"><b>Documentation</b></a> ·
  <a href="https://drmaroc.github.io/hashtoll/docs/getting-started">Getting started</a> ·
  <a href="https://drmaroc.github.io/hashtoll/docs/protocol">Protocol</a> ·
  <a href="https://drmaroc.github.io/hashtoll/docs/security">Security</a> ·
  <a href="https://github.com/drmaroc/hashtoll">Repository</a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@drmaroc/hashtoll-angular"><img src="https://img.shields.io/npm/v/%40drmaroc%2Fhashtoll-angular" alt="npm"></a>
  <a href="https://github.com/drmaroc/hashtoll/actions/workflows/ci.yml"><img src="https://github.com/drmaroc/hashtoll/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI"></a>
  <a href="https://github.com/drmaroc/hashtoll/blob/master/LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue" alt="License: Apache-2.0"></a>
</p>
<!-- /package-only -->

hashtoll for Angular forms: one standalone component inside the form, which is also a form control. It fetches a
challenge from your server as soon as the form is shown, solves it without any action from the visitor, and gives the
answer to the form. The server side is the Spring Boot starter,
[`@drmaroc/hashtoll-server`](https://www.npmjs.com/package/@drmaroc/hashtoll-server) on a JavaScript server, or any
server that follows [the protocol](https://drmaroc.github.io/hashtoll/docs/protocol).

Angular 22. It works with server-side rendering and prerendering: the server renders the status line, and the widget
is created in the browser only, after hydration.

## Installing

```bash
npm install @drmaroc/hashtoll-angular
```

Angular 22 (`@angular/core` and `@angular/forms`); Node 22 or later to build. Add
[`@drmaroc/hashtoll`](https://www.npmjs.com/package/@drmaroc/hashtoll) (`npm install @drmaroc/hashtoll`) only to
import its helpers, such as `withAnswer` below.

On the server, the Spring Boot starter (`com.drmaroc.hashtoll:hashtoll-spring-boot-starter`, the same version) serves
challenges at `GET /hashtoll/challenge` and checks the answer on every endpoint marked `@HashtollRequired`: see
[Spring Boot](https://drmaroc.github.io/hashtoll/docs/spring-boot).

## A form

```ts
import { Component } from "@angular/core";
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from "@angular/forms";
import { Hashtoll } from "@drmaroc/hashtoll-angular";

@Component({
  selector: "app-sign-up",
  imports: [ReactiveFormsModule, Hashtoll],
  template: `
    <form [formGroup]="form" (ngSubmit)="send()">
      <input formControlName="email" type="email" />
      <hashtoll-challenge formControlName="hashtoll" challengeUrl="/hashtoll/challenge" />
      <button [disabled]="form.invalid">Sign up</button>
    </form>
  `,
})
export class SignUp {
  readonly form = new FormGroup({
    email: new FormControl("", { nonNullable: true, validators: Validators.required }),
    hashtoll: new FormControl<string | null>(null),
  });

  send() {
    // POST this.form.value: the server reads the answer from the `hashtoll` field.
  }
}
```

The control's value is the answer, `null` until there is one, and the control is invalid (error `hashtoll`) until
then: keep the submit button disabled while the form is invalid.

Without Angular forms, in a form the browser sends itself, the answer goes in a hidden field named `hashtoll`; use the
component's state to enable the button. (In a component that imports `FormsModule` or `ReactiveFormsModule`, mark such
a form `ngNoForm`, or Angular takes over its submission.)

```html
<form method="post" action="/sign-up">
  <input name="email" type="email" required />
  <hashtoll-challenge #check="hashtoll" challengeUrl="/hashtoll/challenge" />
  <button [disabled]="check.state() !== 'ready'">Sign up</button>
</form>
```

## Inputs, outputs and methods

| Input | Default | |
| --- | --- | --- |
| `challengeUrl` | (required) | The server's challenge endpoint |
| `field` | `hashtoll` | The hidden field the answer goes in, for a form the browser sends: the server's `hashtoll.field` |
| `minimumTime` | `4000` | Shortest solving time in milliseconds: above the server's `hashtoll.minimum-time` (3 s by default) by the time a challenge request may take |
| `credentials` | `same-origin` | Whether the challenge request sends cookies |
| `labels` | English | The texts, in the page's language (below) |
| `dir` | inherited | `ltr`, `rtl` or `auto` |

| Output | |
| --- | --- |
| `answer` | Each new answer, for a request the page builds itself |
| `stateChange` | `working`, `ready`, `failed` or `expired` |
| `failure` | Why fetching or solving failed, for logs; the visitor sees the `failed` label |

| Member | |
| --- | --- |
| `state()` | The current state, a signal |
| `reset()` | Fetch and solve a new challenge |

The component is exported as `hashtoll`, for a template reference (`#check="hashtoll"`).

## States and texts

The component shows one line of status, announced politely to screen readers, and a button only when the check
failed. Pass every text in the page's language:

```html
<hashtoll-challenge
  formControlName="hashtoll"
  challengeUrl="/hashtoll/challenge"
  dir="rtl"
  [labels]="{
    working: 'جارٍ التحقق…',
    ready: 'جاهز للإرسال.',
    failed: 'تعذّر إتمام التحقق.',
    expired: 'انتهت صلاحية التحقق، جارٍ التحقق من جديد…',
    retry: 'إعادة المحاولة'
  }"
/>
```

| State | When | Label |
| --- | --- | --- |
| `working` | Fetching a challenge and solving it | `working` |
| `ready` | The answer is in the form | `ready` |
| `failed` | Fetching or solving failed; a button lets the visitor try again | `failed`, `retry` |
| `expired` | The answer expired before the form was sent; a new challenge is on its way | `expired` |

The component has no colors of its own. Style the `hashtoll-challenge` element and its `[data-state="…"]`: the status
is a `span` with `role="status"`, the button a plain `button`. The element is inline unless you style it otherwise.

## When the server refuses, or the form stays on the page

Each answer is accepted once. After the form is sent, reset it (`form.reset()`): the component fetches and solves a
new challenge, without marking the form changed. After the server refused the form, when the form keeps its values,
call `reset()` on the component:

```ts
readonly hashtoll = viewChild.required(Hashtoll);
// after the response:
this.hashtoll().reset();
```

## A request the page builds itself

The form's value carries the answer as a field. To send it in a header instead, use `withAnswer` from
`@drmaroc/hashtoll` with the control's value, or with the `answer` output:

```ts
import { withAnswer } from "@drmaroc/hashtoll";

const { hashtoll, ...data } = this.form.getRawValue();
await fetch("/api/sign-up", withAnswer({ method: "POST", body: JSON.stringify(data) }, hashtoll!));
```

With `HttpClient`, set the `Hashtoll` header (the server's `hashtoll.header`) to the answer.

## License

Apache License 2.0. The widget is ALTCHA's, under the MIT License: see [`NOTICE`](https://github.com/drmaroc/hashtoll/blob/master/NOTICE).
