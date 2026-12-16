/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.test;

import com.drmaroc.hashtoll.Challenge;
import com.drmaroc.hashtoll.Challenges;
import com.drmaroc.hashtoll.Settings;
import com.drmaroc.hashtoll.SigningKey;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.Clock;
import java.time.Duration;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Objects;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Answers for an application's tests: solves challenges the way the browser does, and makes fresh answers an
 * application accepts.
 *
 * <p>Add {@code com.drmaroc.hashtoll:hashtoll-test} with {@code <scope>test</scope>} only: a server never needs a
 * solver. This one makes no attempt to be fast; it is for tests, not for clients.
 *
 * <p>In a test, send {@link #fresh(String)}, made with the key the application under test runs with, where a browser
 * would send its answer: the {@code Hashtoll} header, or the {@code hashtoll} field of a form or JSON body. Send the
 * same answer twice to test the refusal of a reused challenge, or make one with another key to test a forged one.
 *
 * <pre>{@code
 * mvc.perform(post("/sign-up").header("Hashtoll", HashtollSolver.fresh(key)) …)
 * }</pre>
 *
 * <p>Thread-safe: every method is static and keeps no state.
 */
public final class HashtollSolver {

    /**
     * How long before the clock's now a {@linkplain #fresh(SigningKey, Clock) fresh} challenge is issued: 5 minutes,
     * so its answer passes any minimum time shorter than that.
     */
    public static final Duration ISSUED_BEFORE = Duration.ofMinutes(5);

    /**
     * How long a {@linkplain #fresh(SigningKey, Clock) fresh} challenge can be answered after it is issued: 1 hour.
     * The expiry is written into the signed challenge, so the server's own {@code expiry} setting does not apply.
     */
    public static final Duration EXPIRY = Duration.ofHours(1);

    /**
     * The settings of a fresh challenge: cost 10 and a counter from 0 to 50, so it solves in milliseconds. A server
     * checks an answer's signature, expiry and minimum time, not the cost it issues challenges at, so it accepts it.
     */
    private static final Settings CHEAP = Settings.DEFAULTS.withCost(10).withCounterRange(0, 50).withExpiry(EXPIRY);

    private static final HexFormat HEX = HexFormat.of();
    private static final String HMAC_SHA_256 = "HmacSHA256";
    private static final int BLOCK_LENGTH = 32;

    private HashtollSolver() {
    }

    /**
     * Makes a fresh answer with the system clock: a cheap challenge signed with {@code key}, issued
     * {@link #ISSUED_BEFORE} ago, then solved.
     *
     * @param key the signing key of the application under test, at least {@value SigningKey#MIN_BYTES} bytes in
     *            UTF-8
     * @return the answer, base64 of its JSON, to send as a client does; accepted once by an application running with
     *         {@code key} and a minimum time shorter than {@link #ISSUED_BEFORE}
     * @throws NullPointerException     if {@code key} is {@code null}
     * @throws IllegalArgumentException if {@code key} is shorter than {@value SigningKey#MIN_BYTES} bytes
     */
    public static String fresh(String key) {
        return fresh(SigningKey.of(key), Clock.systemUTC());
    }

    /**
     * Makes a fresh answer for an application whose clock is {@code clock}: a cheap challenge signed with
     * {@code key}, issued {@link #ISSUED_BEFORE} before the clock's now, then solved.
     *
     * @param key   the signing key of the application under test, at least {@value SigningKey#MIN_BYTES} bytes in
     *              UTF-8
     * @param clock the clock of the application under test, a fixed one for example
     * @return the answer, base64 of its JSON, to send as a client does
     * @throws NullPointerException     if {@code key} or {@code clock} is {@code null}
     * @throws IllegalArgumentException if {@code key} is shorter than {@value SigningKey#MIN_BYTES} bytes
     */
    public static String fresh(String key, Clock clock) {
        return fresh(SigningKey.of(key), clock);
    }

    /**
     * Makes a fresh answer with the system clock, from a signing key already made.
     *
     * @param key the signing key of the application under test
     * @return the answer, base64 of its JSON, to send as a client does
     * @throws NullPointerException if {@code key} is {@code null}
     * @see #fresh(String)
     */
    public static String fresh(SigningKey key) {
        return fresh(key, Clock.systemUTC());
    }

    /**
     * Makes a fresh answer for an application whose clock is {@code clock}, from a signing key already made.
     *
     * @param key   the signing key of the application under test
     * @param clock the clock of the application under test
     * @return the answer, base64 of its JSON, to send as a client does
     * @throws NullPointerException if {@code key} or {@code clock} is {@code null}
     * @see #fresh(String, Clock)
     */
    public static String fresh(SigningKey key, Clock clock) {
        Objects.requireNonNull(key, "key");
        Objects.requireNonNull(clock, "clock");
        Clock issued = Clock.offset(clock, ISSUED_BEFORE.negated());
        return solve(new Challenges(key, CHEAP, issued).issue());
    }

    /**
     * Solves a challenge as the browser does: tries counters from 0 upwards until the derived key starts with the
     * challenge's key prefix, then encodes the challenge and its solution.
     *
     * <p>Expect about {@code counter × cost} PBKDF2 iterations: milliseconds for a {@linkplain #fresh(String) fresh}
     * challenge, seconds for one issued with the protocol's defaults. Never returns for a challenge whose prefix no
     * counter up to {@link Settings#MAX_COUNTER} matches, such as one with a tampered prefix: give a test a timeout
     * if it solves challenges it did not issue.
     *
     * @param challenge the challenge, as {@link Challenges#issue()} returns it
     * @return the answer, base64 of {@code {"challenge":…,"solution":{"counter":…,"derivedKey":"…"}}}
     * @throws NullPointerException     if {@code challenge} is {@code null}
     * @throws IllegalArgumentException if the challenge's nonce or salt is not hex
     * @throws IllegalStateException    if no counter up to {@link Settings#MAX_COUNTER} matches
     */
    public static String solve(Challenge challenge) {
        Objects.requireNonNull(challenge, "challenge");
        byte[] nonce = HEX.parseHex(challenge.nonce());
        byte[] salt = HEX.parseHex(challenge.salt());
        String prefix = challenge.keyPrefix();
        ByteBuffer password = ByteBuffer.allocate(nonce.length + Integer.BYTES).put(nonce);
        for (long counter = 0; counter <= Settings.MAX_COUNTER; counter++) {
            password.putInt(nonce.length, (int) counter);
            String derived = HEX.formatHex(deriveKey(password.array(), salt, challenge.cost()));
            if (derived.startsWith(prefix)) {
                String json = "{\"challenge\":" + challenge.toJson() + ",\"solution\":{\"counter\":" + counter
                        + ",\"derivedKey\":\"" + derived + "\"}}";
                return Base64.getEncoder().encodeToString(json.getBytes(StandardCharsets.UTF_8));
            }
        }
        throw new IllegalStateException("no counter matches the challenge's key prefix");
    }

    /**
     * PBKDF2-HMAC-SHA-256 for one 32-byte block, over raw password bytes; written here rather than taken from the
     * core, so the two implementations check each other.
     */
    static byte[] deriveKey(byte[] password, byte[] salt, int iterations) {
        try {
            Mac mac = Mac.getInstance(HMAC_SHA_256);
            mac.init(new SecretKeySpec(password, HMAC_SHA_256));
            mac.update(salt);
            byte[] u = mac.doFinal(new byte[] {0, 0, 0, 1});
            byte[] t = u.clone();
            for (int i = 1; i < iterations; i++) {
                mac.update(u);
                mac.doFinal(u, 0);
                for (int j = 0; j < BLOCK_LENGTH; j++) {
                    t[j] ^= u[j];
                }
            }
            return t;
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HMAC-SHA-256 is not available", e);
        }
    }
}
