/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll;

import java.time.Duration;
import java.util.Objects;

/**
 * The values a server may set, described under "Settings" in {@code protocol/README.md}.
 *
 * <p>Start from {@link #DEFAULTS} and change what you need with the {@code with…} methods; each returns a new,
 * validated instance:
 *
 * <pre>{@code
 * Settings settings = Settings.DEFAULTS.withCost(8_000).withExpiry(Duration.ofMinutes(5));
 * }</pre>
 *
 * <p><b>Tuning the work.</b> A client tries counters from 0 upwards; each try costs {@code cost} PBKDF2 iterations,
 * so its expected work is about the secret counter (drawn from {@code counterMin..counterMax}) times {@code cost}.
 * Checking an answer costs the server one derivation of {@code cost} iterations, and so does issuing a challenge.
 * Measure on the slowest devices you serve before raising either.
 *
 * <p><b>When a change applies.</b> {@code cost}, the counter range and {@code expiry} are written into each challenge
 * when it is issued, so a change affects only challenges issued afterwards. {@code minimumTime} is read when an
 * answer is checked, so a change applies at once, to challenges already issued too.
 *
 * <p>Instances are immutable and thread-safe.
 *
 * @param cost        PBKDF2 iterations per try; at least 1
 * @param counterMin  the smallest secret counter, inclusive; at least 0
 * @param counterMax  the largest secret counter, inclusive; at least {@code counterMin} and at most
 *                    {@link #MAX_COUNTER}
 * @param expiry      how long a challenge can be answered after it is issued; at least one second. Used challenges
 *                    are remembered this long, so it also sizes the store of {@link UsedAnswers}
 * @param minimumTime how soon after issue an answer is accepted at the earliest; zero turns the check off, and it
 *                    must be shorter than {@code expiry}. Whole seconds count: any fraction is ignored
 */
public record Settings(int cost, long counterMin, long counterMax, Duration expiry, Duration minimumTime) {

    /** The protocol's defaults: cost 5 000, counter 5 000 to 10 000, expiry 10 minutes, minimum time 3 seconds. */
    public static final Settings DEFAULTS =
            new Settings(5_000, 5_000, 10_000, Duration.ofMinutes(10), Duration.ofSeconds(3));

    /** The largest counter the protocol allows, {@code 2^32 - 1}: the counter travels as 4 bytes. */
    public static final long MAX_COUNTER = 0xFFFF_FFFFL;

    /**
     * Validates the settings; see the record's description for each component's limits.
     *
     * @param cost        PBKDF2 iterations per try
     * @param counterMin  the smallest secret counter, inclusive
     * @param counterMax  the largest secret counter, inclusive
     * @param expiry      how long a challenge can be answered
     * @param minimumTime how soon after issue an answer is accepted at the earliest
     * @throws NullPointerException     if {@code expiry} or {@code minimumTime} is {@code null}
     * @throws IllegalArgumentException if a value is outside its limits
     */
    public Settings {
        Objects.requireNonNull(expiry, "expiry");
        Objects.requireNonNull(minimumTime, "minimumTime");
        if (cost < 1) {
            throw new IllegalArgumentException("cost must be at least 1");
        }
        if (counterMin < 0 || counterMax < counterMin || counterMax > MAX_COUNTER) {
            throw new IllegalArgumentException("counter range must satisfy 0 <= counterMin <= counterMax <= "
                    + MAX_COUNTER);
        }
        if (expiry.toSeconds() < 1) {
            throw new IllegalArgumentException("expiry must be at least 1 second");
        }
        if (minimumTime.isNegative() || minimumTime.compareTo(expiry) >= 0) {
            throw new IllegalArgumentException("minimumTime must be zero or more and shorter than expiry");
        }
    }

    /**
     * Returns these settings with another cost.
     *
     * @param cost PBKDF2 iterations per try; at least 1
     * @return a new instance
     * @throws IllegalArgumentException if {@code cost} is less than 1
     */
    public Settings withCost(int cost) {
        return new Settings(cost, counterMin, counterMax, expiry, minimumTime);
    }

    /**
     * Returns these settings with another counter range.
     *
     * @param counterMin the smallest secret counter, inclusive
     * @param counterMax the largest secret counter, inclusive
     * @return a new instance
     * @throws IllegalArgumentException unless {@code 0 <= counterMin <= counterMax <= }{@link #MAX_COUNTER}
     */
    public Settings withCounterRange(long counterMin, long counterMax) {
        return new Settings(cost, counterMin, counterMax, expiry, minimumTime);
    }

    /**
     * Returns these settings with another expiry.
     *
     * @param expiry how long a challenge can be answered; at least one second and longer than the minimum time
     * @return a new instance
     * @throws NullPointerException     if {@code expiry} is {@code null}
     * @throws IllegalArgumentException if {@code expiry} is too short
     */
    public Settings withExpiry(Duration expiry) {
        return new Settings(cost, counterMin, counterMax, expiry, minimumTime);
    }

    /**
     * Returns these settings with another minimum time.
     *
     * @param minimumTime how soon after issue an answer is accepted at the earliest; zero turns the check off
     * @return a new instance
     * @throws NullPointerException     if {@code minimumTime} is {@code null}
     * @throws IllegalArgumentException if {@code minimumTime} is negative or not shorter than the expiry
     */
    public Settings withMinimumTime(Duration minimumTime) {
        return new Settings(cost, counterMin, counterMax, expiry, minimumTime);
    }
}
