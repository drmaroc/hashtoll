/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll;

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
 *   <li>A mark is kept at least until its expiry has passed. Forgetting it earlier would let the answer be accepted
 *       again.</li>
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
     * Marks a challenge used until {@code expiresAt}, atomically.
     *
     * @param signature the challenge's signature, which identifies it
     * @param expiresAt when the challenge expires; the mark may be forgotten after this instant
     * @return {@code true} when the challenge was not marked before and is marked now; {@code false} when it was
     *         already marked, or when the store cannot record the mark
     */
    boolean markUsed(String signature, Instant expiresAt);

    /**
     * Forgets the marks whose expiry is before {@code now}. Call it now and then, for example from a scheduled task,
     * to keep the store small; it never changes which answers are accepted.
     *
     * @param now the current time; marks expiring at or after it are kept
     */
    void purgeExpired(Instant now);
}
