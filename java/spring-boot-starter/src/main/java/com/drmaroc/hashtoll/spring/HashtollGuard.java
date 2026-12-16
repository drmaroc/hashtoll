/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import com.drmaroc.hashtoll.Answers;
import com.drmaroc.hashtoll.Challenge;
import com.drmaroc.hashtoll.Challenges;
import com.drmaroc.hashtoll.Outcome;
import java.util.Objects;

/**
 * Issues challenges and requires answers, counting both: the starter's entry point to the core.
 *
 * <p>{@link HashtollRequired} and the challenge endpoint use it. Inject it to protect something else, a message
 * listener for example:
 *
 * <pre>{@code
 * guard.require(message.getHeader("hashtoll"));   // throws HashtollRefusedException when refused
 * }</pre>
 *
 * <p>Thread-safe.
 */
public final class HashtollGuard {

    private final Challenges challenges;
    private final Answers answers;
    private final HashtollMetrics metrics;

    HashtollGuard(Challenges challenges, Answers answers, HashtollMetrics metrics) {
        this.challenges = Objects.requireNonNull(challenges, "challenges");
        this.answers = Objects.requireNonNull(answers, "answers");
        this.metrics = Objects.requireNonNull(metrics, "metrics");
    }

    /**
     * Issues a new challenge.
     *
     * @return the challenge; send {@link Challenge#toJson()}
     */
    public Challenge issue() {
        Challenge challenge = challenges.issue();
        metrics.issued();
        return challenge;
    }

    /**
     * Checks an answer and uses it up, or refuses.
     *
     * @param answer the answer as the client sent it, or {@code null} when it sent none
     * @throws HashtollRefusedException when the answer is missing or refused, the same for every reason
     */
    public void require(String answer) {
        Outcome outcome = answers.check(answer);
        metrics.checked(outcome);
        if (!outcome.accepted()) {
            throw new HashtollRefusedException();
        }
    }
}
