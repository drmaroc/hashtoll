/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll;

import java.time.Instant;

/**
 * A signed challenge, as the server sends it to a client; section 1 of {@code protocol/README.md}.
 *
 * <p>Get one from {@link Challenges#issue()} and send {@link #toJson()} as the body of the challenge endpoint's
 * response, with {@code Content-Type: application/json} and {@code Cache-Control: no-store}. Nothing about it needs to
 * be stored: everything the server needs later comes back, signed, with the answer.
 *
 * <p>The client's work is to find the counter whose derived key starts with {@link #keyPrefix()}; the counter
 * itself is never sent. The algorithm and key length are fixed by the protocol: see {@link #ALGORITHM} and
 * {@link #KEY_LENGTH}.
 *
 * <p>Build one only through {@link Challenges}: a challenge made with this record's constructor carries whatever
 * signature it is given, and a server will refuse answers to it unless that signature is right.
 *
 * @param cost      PBKDF2 iterations per try
 * @param issuedAt  when it was issued, in Unix seconds; travels as {@code data.issuedAt}
 * @param expiresAt when it expires, in Unix seconds: answers are refused after this second
 * @param keyPrefix hex of the first 16 bytes of the key derived from the secret counter
 * @param nonce     hex of 16 random bytes, the first part of every password the client tries
 * @param salt      hex of 16 random bytes, the PBKDF2 salt
 * @param signature hex of the HMAC-SHA-256 of the parameters in canonical form; also identifies the challenge in
 *                  {@link UsedAnswers}
 */
public record Challenge(int cost, long issuedAt, long expiresAt, String keyPrefix, String nonce, String salt,
        String signature) {

    /** The only algorithm the protocol accepts. */
    public static final String ALGORITHM = "PBKDF2/SHA-256";

    /** The only derived-key length the protocol accepts, in bytes. */
    public static final int KEY_LENGTH = 32;

    /**
     * Returns when the challenge expires, for a store or a response header.
     *
     * @return {@link #expiresAt()} as an instant
     */
    public Instant expiry() {
        return Instant.ofEpochSecond(expiresAt);
    }

    /**
     * Returns the challenge as the endpoint sends it: {@code {"parameters":{…},"signature":"…"}}, keys sorted, no
     * whitespace.
     *
     * @return the JSON text, ASCII only
     */
    public String toJson() {
        return "{\"parameters\":" + canonicalParameters() + ",\"signature\":\"" + signature + "\"}";
    }

    /**
     * Returns the parameters as the signature covers them.
     *
     * @return the canonical JSON of the parameters
     * @see #canonicalParameters(String, long, long, long, long, String, String, String)
     */
    String canonicalParameters() {
        return canonicalParameters(ALGORITHM, cost, issuedAt, expiresAt, KEY_LENGTH, keyPrefix, nonce, salt);
    }

    /**
     * Writes parameters in canonical form: their JSON with the keys of every object sorted and no whitespace, byte for
     * byte what JavaScript's {@code JSON.stringify} writes for the sorted object.
     *
     * <p>Exact only because every value is an integer or an ASCII string with no {@code "}, {@code \} or control
     * character, so nothing needs escaping. Callers must ensure it: {@link Challenges} writes hex and the fixed
     * algorithm, and {@link Answers} checks the algorithm and the hex before calling this.
     *
     * @param algorithm the algorithm
     * @param cost      PBKDF2 iterations
     * @param issuedAt  issue time, Unix seconds
     * @param expiresAt expiry time, Unix seconds
     * @param keyLength derived-key length, bytes
     * @param keyPrefix lowercase hex
     * @param nonce     lowercase hex
     * @param salt      lowercase hex
     * @return the canonical JSON text
     */
    static String canonicalParameters(String algorithm, long cost, long issuedAt, long expiresAt, long keyLength,
            String keyPrefix, String nonce, String salt) {
        return "{\"algorithm\":\"" + algorithm + "\""
                + ",\"cost\":" + cost
                + ",\"data\":{\"issuedAt\":" + issuedAt + "}"
                + ",\"expiresAt\":" + expiresAt
                + ",\"keyLength\":" + keyLength
                + ",\"keyPrefix\":\"" + keyPrefix + "\""
                + ",\"nonce\":\"" + nonce + "\""
                + ",\"salt\":\"" + salt + "\"}";
    }
}
