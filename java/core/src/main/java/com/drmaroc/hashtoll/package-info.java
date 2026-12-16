/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Issuing and checking hashtoll challenges: a signed proof of work a browser solves before submitting a form. The
 * protocol is described in {@code protocol/README.md} at the root of the repository.
 *
 * <pre>{@code
 * SigningKey key = SigningKey.of(System.getenv("HASHTOLL_KEY"));   // at least 32 bytes
 * Clock clock = Clock.systemUTC();
 * Challenges challenges = new Challenges(key, Settings.DEFAULTS, clock);
 * Answers answers = new Answers(key, Settings.DEFAULTS, clock, new InMemoryUsedAnswers(clock));
 *
 * // challenge endpoint
 * String json = challenges.issue().toJson();
 *
 * // protected endpoint
 * if (!answers.check(field).accepted()) {
 *     // refuse, the same way whatever the reason
 * }
 * }</pre>
 *
 * <p>Only the JDK is used: SHA-256 and HMAC from {@code javax.crypto}, constant-time comparison with
 * {@link java.security.MessageDigest#isEqual}.
 */
package com.drmaroc.hashtoll;
