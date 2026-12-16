/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll;

import java.nio.charset.StandardCharsets;
import java.util.Objects;
import javax.crypto.Mac;

/**
 * The server's secret key, with which it signs challenges (HMAC-SHA-256) and recognises the ones it issued.
 *
 * <p>The key is a string; its UTF-8 bytes are the HMAC key, as the protocol says. It must be at least
 * {@value #MIN_BYTES} bytes long: use a random value, for example 32 random bytes in base64, and read it from the
 * environment or a secret store, never from code or a committed file. Whoever holds the key can sign challenges that
 * need no work, so treat it like a password.
 *
 * <p>Every server instance that checks answers needs the same key as the instances that issue challenges. To change
 * it without refusing challenges already issued, see the previous-key constructor of {@link Answers}.
 *
 * <p>Instances are immutable and thread-safe. {@link #toString()} never reveals the key.
 */
public final class SigningKey {

    /** The shortest key accepted, in UTF-8 bytes. */
    public static final int MIN_BYTES = 32;

    private final byte[] bytes;

    private SigningKey(byte[] bytes) {
        this.bytes = bytes;
    }

    /**
     * Makes a signing key from its secret value.
     *
     * @param key the secret, at least {@value #MIN_BYTES} bytes in UTF-8
     * @return the signing key
     * @throws NullPointerException     if {@code key} is {@code null}
     * @throws IllegalArgumentException if {@code key} is shorter than {@value #MIN_BYTES} bytes; the message never
     *                                  contains the key
     */
    public static SigningKey of(String key) {
        Objects.requireNonNull(key, "key");
        byte[] bytes = key.getBytes(StandardCharsets.UTF_8);
        if (bytes.length < MIN_BYTES) {
            throw new IllegalArgumentException("the signing key must be at least " + MIN_BYTES + " bytes");
        }
        return new SigningKey(bytes);
    }

    /**
     * Signs a message.
     *
     * @param message the text to sign, encoded as UTF-8
     * @return {@code hex(HMAC-SHA-256(key, message))}, 64 lowercase hex characters
     */
    String sign(String message) {
        Mac mac = Pbkdf2.hmacSha256(bytes);
        return Hex.of(mac.doFinal(message.getBytes(StandardCharsets.UTF_8)));
    }

    /**
     * Describes the key without revealing it, so a key logged by mistake leaks nothing.
     *
     * @return {@code "SigningKey[redacted]"}
     */
    @Override
    public String toString() {
        return "SigningKey[redacted]";
    }
}
