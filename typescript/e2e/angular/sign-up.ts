/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

// An Angular form with the component as a form control, sent with fetch. Prerendered: the server renders it first.
import { Component, signal } from "@angular/core";
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from "@angular/forms";
import { Hashtoll } from "@drmaroc/hashtoll-angular";

@Component({
  selector: "sign-up",
  imports: [ReactiveFormsModule, Hashtoll],
  template: `
    <form [formGroup]="form" (ngSubmit)="send()">
      <input name="email" formControlName="email" type="email" />
      <hashtoll-challenge formControlName="hashtoll" challengeUrl="/hashtoll/challenge" [minimumTime]="1500" />
      <button [disabled]="form.invalid">Sign up</button>
    </form>
    <output>{{ results().join(", ") }}</output>
  `,
})
export class SignUp {
  readonly form = new FormGroup({
    email: new FormControl("someone@example.org", { nonNullable: true, validators: Validators.required }),
    hashtoll: new FormControl<string | null>(null),
  });
  readonly results = signal<string[]>([]);

  async send() {
    const { email, hashtoll } = this.form.getRawValue();
    const response = await fetch("/sign-up", {
      method: "POST",
      body: new URLSearchParams({ email, hashtoll: hashtoll ?? "" }),
    });
    const result = `${response.status} ${await response.text()}`;
    this.results.update((results) => [...results, result]);
    // Each answer is accepted once: a new one for the next sending.
    this.form.reset();
  }
}
