/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll;

import java.time.Duration;
import java.time.Instant;

/**
 * Remembers which challenges were used, until they expire, so each challenge is accepted once (check 7 of
 * {@code protocol/README.md}).
 *
 * <p>A challenge is identified by its signature: 64 lowercase hex characters, unique to it. Nothing else about the
 * answer, the client or the form is given to a store, so a store holds no personal data.
 *
 * <p><b>Contract for implementations.</b>
 * <ul>
 *   <li>Thread-safe, and {@link #markUsed} atomic: of two calls with the same signature, at most one returns
 *       {@code true}, even from different threads or, for a shared store, different instances.</li>
 *   <li>A mark is kept at least {@link #PURGE_GRACE} past its expiry. An answer is accepted until the second after
 *       its expiry, and instances' clocks differ: forgetting a mark sooner could let the answer be accepted again.</li>
 *   <li>When the store cannot record a mark, {@link #markUsed} returns {@code false} (the answer is refused) or
 *       throws (the exception propagates from {@link Answers#check(String)}, and the request fails). Never return
 *       {@code true} without recording the mark.</li>
 * </ul>
 *
 * <p>{@link InMemoryUsedAnswers} suits an application running one instance. An application running several needs a
 * store they all share, such as a database table with the signature as primary key.
 */
public interface UsedAnswers {

    /**
     * How long past its expiry a mark is kept at least: one minute, which covers the second an answer stays
     * acceptable after its expiry and the clock differences between instances.
     */
    Duration PURGE_GRACE = Duration.ofMinutes(1);

    /**
     * Marks a challenge used until {@code expiresAt}, atomically.
     *
     * @param signature the challenge's signature, which identifies it
     * @param expiresAt when the challenge expires; the mark may be forgotten after this instant
     * @return {@code true} when the challenge was not marked before and is marked now; {@code false} when it was
     *         already marked, or when the store cannot record the mark
     */
    boolean markUsed(String signature, Instant expiresAt);

    /**
     * Forgets the marks that expired more than {@link #PURGE_GRACE} before {@code now}. Call it now and then, for
     * example from a scheduled task, to keep the store small; thanks to the grace, it never changes which answers are
     * accepted.
     *
     * @param now the current time; marks expiring at or after {@code now - PURGE_GRACE} are kept
     */
    void purgeExpired(Instant now);
}
