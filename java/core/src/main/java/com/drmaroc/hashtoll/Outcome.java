/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll;

/**
 * The result of {@link Answers#check(String)}: accepted, or refused by one of the protocol's checks.
 *
 * <p><b>Act on {@link #accepted()} only.</b> The protocol has one refusal for every reason, so a client learns
 * nothing it could use to adjust: never send which check failed in a response, and never write it in a log line about
 * one request. The refusal constants exist for tests and for metrics that count refusals by reason, for example a
 * counter tagged with {@link #name()}; such counts reveal nothing about one request.
 *
 * <p>The refusals are listed in the order the checks run, as section 3 of {@code protocol/README.md} gives it.
 */
public enum Outcome {

    /** Every check passed, and the challenge is now marked used. */
    ACCEPTED,

    /** Check 1: the field is missing, longer than {@link Answers#MAX_FIELD_LENGTH}, or not the answer's shape. */
    REFUSED_MALFORMED,

    /** Check 2: an algorithm or derived-key length other than the protocol's. */
    REFUSED_ALGORITHM,

    /** Check 3: the challenge was not signed with the server's key, or was changed after signing. */
    REFUSED_SIGNATURE,

    /** Check 4: the challenge expired before the answer arrived. */
    REFUSED_EXPIRED,

    /** Check 5: the answer arrived sooner than the minimum time after issue. */
    REFUSED_TOO_FAST,

    /** Check 6: the derived key is wrong for the counter, or does not start with the key prefix. */
    REFUSED_WORK,

    /** Check 7: the challenge was already used, or the store of used challenges could not take it. */
    REFUSED_REUSED;

    /**
     * Tells whether the answer was accepted: the only thing a caller should act on.
     *
     * @return {@code true} for {@link #ACCEPTED}, {@code false} for every refusal
     */
    public boolean accepted() {
        return this == ACCEPTED;
    }
}
