/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import com.drmaroc.hashtoll.Outcome;

/**
 * Counts what the starter does. Counts only: never an answer, an address or anything from a request.
 *
 * <p>With Micrometer and a {@code MeterRegistry} ({@link MicrometerHashtollMetrics}), two counters:
 * <ul>
 *   <li>{@value #ISSUED}: challenges issued;</li>
 *   <li>{@value #CHECKED}: answers checked, tagged {@code outcome} with {@code accepted} or the refusal
 *       ({@code refused_malformed}, {@code refused_signature}, …), or {@code error} when the store of used challenges
 *       failed and the answer was refused. By reason in metrics only: no response or log line tells which check
 *       refused.</li>
 * </ul>
 */
interface HashtollMetrics {

    /** Name of the counter of challenges issued. */
    String ISSUED = "hashtoll.challenges.issued";

    /** Name of the counter of answers checked. */
    String CHECKED = "hashtoll.answers.checked";

    /** Metrics that count nothing, when Micrometer is absent. */
    HashtollMetrics NONE = new HashtollMetrics() {
        @Override
        public void issued() {
        }

        @Override
        public void checked(Outcome outcome) {
        }

        @Override
        public void failed() {
        }
    };

    /** Counts one challenge issued. */
    void issued();

    /**
     * Counts one answer checked.
     *
     * @param outcome how the check ended
     */
    void checked(Outcome outcome);

    /** Counts one answer refused because the store of used challenges failed. */
    void failed();
}
