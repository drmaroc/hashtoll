/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * hashtoll in the browser, without a framework: fetch a challenge, have it solved, and send the answer with a form.
 *
 * - A page with forms: {@link setUpWidgets} configures the pinned ALTCHA widget, which solves the challenge and fills a
 *   form field with the answer.
 * - A request the page builds itself: {@link withAnswer} puts the widget's answer in a header, {@link appendAnswer} in
 *   form data.
 * - Without the widget: {@link fetchChallenge}, {@link solveChallenge} and {@link encodeAnswer}.
 *
 * The protocol is `protocol/README.md` at the root of the repository.
 *
 * @module
 */

export {
  ALGORITHM,
  ANSWER_FIELD,
  ANSWER_HEADER,
  KEY_LENGTH,
  encodeAnswer,
  isChallenge,
  type Challenge,
  type ChallengeParameters,
  type Solution,
} from "./protocol.js";
export { MAX_COUNTER, solveChallenge, type SolveOptions } from "./solve.js";
export { HashtollError, appendAnswer, fetchChallenge, withAnswer, type FetchChallengeOptions } from "./client.js";
export {
  DEFAULT_MINIMUM_TIME,
  WIDGET_VERSION,
  loadWidget,
  setLabels,
  setUpWidgets,
  widgetConfiguration,
  type WidgetLabels,
  type WidgetOptions,
  type WidgetStart,
} from "./widget.js";
