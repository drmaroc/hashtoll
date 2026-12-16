/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

// A page without a framework: the core configures the widget. ?lang=fr asks for the widget's French labels.
import { setUpWidgets } from "@drmaroc/hashtoll";

const language = new URLSearchParams(location.search).get("lang") ?? undefined;
await setUpWidgets(document.querySelectorAll("altcha-widget"), {
  challengeUrl: "/hashtoll/challenge",
  start: "onload",
  minimumTime: 1500, // the test server's minimum time is 1 s
  ...(language ? { language } : {}),
});
