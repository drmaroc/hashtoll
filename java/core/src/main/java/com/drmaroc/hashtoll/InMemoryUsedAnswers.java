/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll;

import java.time.Clock;
import java.time.Instant;
import java.util.Objects;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

/**
 * Used challenges kept in this process's memory: the store for an application running one instance.
 *
 * <p>Marks are lost when the process stops, so an answer accepted just before a restart could be accepted once more
 * after it, until its challenge expires. Where that matters, or with several instances, use a shared store.
 *
 * <p><b>Bounded, failing closed.</b> It holds at most {@code maxSize} marks. When full, it first forgets the expired
 * ones; if it is still full, {@link #markUsed} returns {@code false} and the answer is refused, rather than a used
 * challenge being forgotten early. Size it above the number of answers accepted during one
 * {@linkplain Settings#expiry() expiry}. Under concurrent calls the size may pass the bound by up to the number of
 * threads.
 *
 * <p>Thread-safe. Marks are forgotten {@link #PURGE_GRACE} after they expire, when the store is full or when
 * {@link #purgeExpired} is called.
 */
public final class InMemoryUsedAnswers implements UsedAnswers {

    /** The default bound: {@value} marks, about 20 megabytes when full. */
    public static final int DEFAULT_MAX_SIZE = 100_000;

    private final ConcurrentMap<String, Instant> used = new ConcurrentHashMap<>();
    private final int maxSize;
    private final Clock clock;

    /**
     * Creates a store bounded at {@link #DEFAULT_MAX_SIZE} marks.
     *
     * @param clock the clock used to forget expired marks when the store is full
     * @throws NullPointerException if {@code clock} is {@code null}
     */
    public InMemoryUsedAnswers(Clock clock) {
        this(DEFAULT_MAX_SIZE, clock);
    }

    /**
     * Creates a store with the given bound.
     *
     * @param maxSize the most marks held; at least 1
     * @param clock   the clock used to forget expired marks when the store is full
     * @throws IllegalArgumentException if {@code maxSize} is less than 1
     * @throws NullPointerException     if {@code clock} is {@code null}
     */
    public InMemoryUsedAnswers(int maxSize, Clock clock) {
        if (maxSize < 1) {
            throw new IllegalArgumentException("maxSize must be at least 1");
        }
        this.maxSize = maxSize;
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    /**
     * {@inheritDoc}
     *
     * <p>When the store is full, marks past their grace are forgotten first; if it is still full, returns
     * {@code false}.
     *
     * @throws NullPointerException if an argument is {@code null}
     */
    @Override
    public boolean markUsed(String signature, Instant expiresAt) {
        Objects.requireNonNull(signature, "signature");
        Objects.requireNonNull(expiresAt, "expiresAt");
        if (used.size() >= maxSize) {
            purgeExpired(clock.instant());
            if (used.size() >= maxSize) {
                return false;
            }
        }
        return used.putIfAbsent(signature, expiresAt) == null;
    }

    @Override
    public void purgeExpired(Instant now) {
        Instant limit = now.minus(PURGE_GRACE);
        used.values().removeIf(expiresAt -> expiresAt.isBefore(limit));
    }

    /**
     * Returns how many marks are held, expired ones included until they are forgotten; for metrics.
     *
     * @return the number of marks
     */
    public int size() {
        return used.size();
    }
}
