/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll;

import java.nio.ByteBuffer;
import java.security.SecureRandom;
import java.time.Clock;
import java.util.Arrays;
import java.util.Objects;
import java.util.random.RandomGenerator;

/**
 * Issues challenges; section 1 of {@code protocol/README.md}.
 *
 * <p>Create one per application and call {@link #issue()} for each request to the challenge endpoint:
 *
 * <pre>{@code
 * Challenges challenges = new Challenges(key, Settings.DEFAULTS, Clock.systemUTC());
 * String body = challenges.issue().toJson();
 * }</pre>
 *
 * <p>Issuing stores nothing and costs one key derivation of {@link Settings#cost()} iterations, a few milliseconds
 * with the defaults. The endpoint is usually public, so limit how often one client may call it, as for any public
 * endpoint that costs work.
 *
 * <p>Thread-safe.
 */
public final class Challenges {

    private static final int RANDOM_BYTES = 16;

    private final SigningKey key;
    private final Settings settings;
    private final Clock clock;
    private final RandomGenerator random;

    /**
     * Creates an issuer that draws its random values from a {@link SecureRandom}.
     *
     * @param key      the key that signs every challenge; {@link Answers} must hold the same key
     * @param settings the cost, counter range and expiry written into each challenge
     * @param clock    the clock for the issue and expiry times; inject a fixed one in tests
     * @throws NullPointerException if an argument is {@code null}
     */
    public Challenges(SigningKey key, Settings settings, Clock clock) {
        this(key, settings, clock, new SecureRandom());
    }

    /**
     * Creates an issuer with the given source of random values, for tests.
     *
     * @param key      the signing key
     * @param settings the settings
     * @param clock    the clock
     * @param random   the source of the nonce, salt and counter; must be cryptographically secure outside tests
     */
    Challenges(SigningKey key, Settings settings, Clock clock, RandomGenerator random) {
        this.key = Objects.requireNonNull(key, "key");
        this.settings = Objects.requireNonNull(settings, "settings");
        this.clock = Objects.requireNonNull(clock, "clock");
        this.random = Objects.requireNonNull(random, "random");
    }

    /**
     * Issues a new challenge: a random nonce and salt, and a secret counter drawn uniformly from the settings'
     * counter range, valid from now until now plus the settings' expiry.
     *
     * @return the signed challenge, to send with {@link Challenge#toJson()}
     */
    public Challenge issue() {
        byte[] nonce = new byte[RANDOM_BYTES];
        byte[] salt = new byte[RANDOM_BYTES];
        long counter;
        synchronized (random) { // RandomGenerator is not thread-safe in general
            random.nextBytes(nonce);
            random.nextBytes(salt);
            counter = random.nextLong(settings.counterMin(), settings.counterMax() + 1);
        }
        return issue(nonce, salt, counter);
    }

    /**
     * Issues a challenge from given random parts, so the protocol's test cases can be reproduced byte for byte.
     *
     * @param nonce   16 bytes
     * @param salt    16 bytes
     * @param counter the secret counter, from 0 to {@link Settings#MAX_COUNTER}
     * @return the signed challenge
     */
    Challenge issue(byte[] nonce, byte[] salt, long counter) {
        long issuedAt = clock.instant().getEpochSecond();
        long expiresAt = issuedAt + settings.expiry().toSeconds();
        byte[] derived = deriveKey(nonce, salt, counter, settings.cost());
        String keyPrefix = Hex.of(Arrays.copyOf(derived, Challenge.KEY_LENGTH / 2));
        String nonceHex = Hex.of(nonce);
        String saltHex = Hex.of(salt);
        String canonical = Challenge.canonicalParameters(Challenge.ALGORITHM, settings.cost(), issuedAt, expiresAt,
                Challenge.KEY_LENGTH, keyPrefix, nonceHex, saltHex);
        return new Challenge(settings.cost(), issuedAt, expiresAt, keyPrefix, nonceHex, saltHex, key.sign(canonical));
    }

    /**
     * Derives the key for one counter: {@code PBKDF2(nonce || uint32be(counter), salt, cost, 32)}. The same function
     * serves issuing, checking, and the client's search.
     *
     * @param nonce   the challenge's nonce
     * @param salt    the challenge's salt
     * @param counter from 0 to {@link Settings#MAX_COUNTER}; written as 4 bytes, big-endian
     * @param cost    PBKDF2 iterations
     * @return the 32-byte derived key
     */
    static byte[] deriveKey(byte[] nonce, byte[] salt, long counter, int cost) {
        byte[] password = ByteBuffer.allocate(nonce.length + Integer.BYTES)
                .put(nonce)
                .putInt((int) counter) // the low 32 bits, big-endian: exact for 0..2^32-1
                .array();
        return Pbkdf2.derive(password, salt, cost, Challenge.KEY_LENGTH);
    }
}
