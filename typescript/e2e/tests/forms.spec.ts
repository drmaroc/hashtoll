/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect, test, type Page } from "@playwright/test";

/** Sends the page's form with fetch, as it stands, and returns the server's status and body. */
const send = (page: Page) =>
  page.evaluate(async () => {
    const form = document.querySelector("form")!;
    const body = new URLSearchParams(new FormData(form) as unknown as Record<string, string>);
    const response = await fetch("/sign-up", { method: "POST", body });
    return { status: response.status, body: await response.text() };
  });

const answer = (page: Page) =>
  page.evaluate(() => new FormData(document.querySelector("form")!).get("hashtoll"));

test.describe("a plain page with the core and the widget", () => {
  test("solves the server's challenge and the form is accepted", async ({ page }) => {
    await page.goto("/plain.html");
    await expect(page.getByText("Verified")).toBeVisible();

    await page.getByRole("button", { name: "Sign up" }).click();

    await expect(page).toHaveURL(/\/sign-up$/);
    await expect(page.locator("body")).toHaveText("accepted");
  });

  test("an answer is accepted once: sent again, it is refused as every refusal is", async ({ page }) => {
    await page.goto("/plain.html");
    await expect(page.getByText("Verified")).toBeVisible();

    expect(await send(page)).toEqual({ status: 200, body: "accepted" });
    const again = await send(page);

    expect(again.status).toBe(400);
    expect(JSON.parse(again.body)).toMatchObject({ code: "HASHTOLL_FAILED" });
  });

  test("a form without an answer is refused", async ({ page }) => {
    await page.goto("/plain.html");
    const refused = await page.evaluate(async () => {
      const response = await fetch("/sign-up", { method: "POST", body: new URLSearchParams({ email: "x" }) });
      return response.status;
    });

    expect(refused).toBe(400);
  });

  test("shows the widget's labels in the language asked for", async ({ page }) => {
    await page.goto("/plain.html?lang=fr");

    await expect(page.getByText("Vérifié")).toBeVisible();
  });
});

test.describe("a React page with the component", () => {
  test("solves without any action, enables the form, and the form is accepted", async ({ page }) => {
    await page.goto("/react.html");
    const submit = page.getByRole("button", { name: "Sign up" });
    await expect(page.getByRole("status")).toHaveText(/Checking/);
    await expect(submit).toBeDisabled();

    await expect(page.getByRole("status")).toHaveText("Ready to send.");
    await expect(submit).toBeEnabled();
    await submit.click();

    await expect(page.locator("body")).toHaveText("accepted");
  });

  test("replaces an answer that expired, and the new one is accepted", async ({ page }) => {
    await page.goto("/react.html");
    await expect(page.getByRole("status")).toHaveText("Ready to send.");
    const first = await answer(page);

    // The test server's challenges live 8 seconds.
    await expect(page.getByRole("status")).toHaveText(/expired/, { timeout: 15_000 });
    await expect(page.getByRole("status")).toHaveText("Ready to send.", { timeout: 15_000 });

    expect(await answer(page)).not.toBe(first);
    expect(await send(page)).toEqual({ status: 200, body: "accepted" });
  });

  test("shows the application's labels, right to left", async ({ page }) => {
    await page.goto("/react.html?lang=ar");

    await expect(page.getByRole("status")).toHaveText("جاهز للإرسال.");
    const component = page.getByRole("status").locator("..");
    await expect(component).toHaveAttribute("dir", "rtl");
    await expect(component).toHaveAttribute("data-state", "ready");
  });
});

test.describe("an Angular page with the component, prerendered", () => {
  // The page's <output> is a status too.
  const status = (page: Page) => page.locator("hashtoll-challenge").getByRole("status");

  test("is rendered on the server with its status and without the widget", async ({ request }) => {
    const html = await (await request.get("/angular/index.html")).text();

    expect(html).toContain('role="status"');
    expect(html).toContain("Checking that this form is sent by a person");
    expect(html).not.toContain("altcha-widget");
  });

  test("solves after hydration, enables the form, and each answer is accepted", async ({ page }) => {
    await page.goto("/angular/index.html");
    const submit = page.getByRole("button", { name: "Sign up" });
    await expect(submit).toBeDisabled();

    await expect(status(page)).toHaveText("Ready to send.");
    await submit.click();
    await expect(page.locator("output")).toHaveText("200 accepted");

    // The page resets its form after sending: the component solves a new challenge, which is accepted too.
    await expect(submit).toBeDisabled();
    await expect(status(page)).toHaveText("Ready to send.");
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(page.locator("output")).toHaveText("200 accepted, 200 accepted");
  });

  test("puts the answer in the hidden field too, for a form the browser sends", async ({ page }) => {
    await page.goto("/angular/index.html");
    await expect(status(page)).toHaveText("Ready to send.");

    expect(await send(page)).toEqual({ status: 200, body: "accepted" });
  });
});
