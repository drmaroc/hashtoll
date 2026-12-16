/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll;

import java.security.InvalidKeyException;
import java.security.NoSuchAlgorithmException;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * PBKDF2 with HMAC-SHA-256 (RFC 8018), over raw password bytes.
 *
 * <p>Written over {@link Mac} because the JDK's {@code PBKDF2WithHmacSHA256} takes the password as characters, while
 * the protocol's password is raw bytes (the nonce followed by the counter).
 */
final class Pbkdf2 {

    private static final String HMAC_SHA_256 = "HmacSHA256";
    private static final int BLOCK_LENGTH = 32;

    private Pbkdf2() {
    }

    /**
     * Derives a key.
     *
     * @param password   the password bytes, used as the HMAC key
     * @param salt       the salt
     * @param iterations the iteration count; at least 1
     * @param length     the key length in bytes; at least 1
     * @return the derived key
     * @throws IllegalArgumentException if {@code iterations} or {@code length} is less than 1
     */
    static byte[] derive(byte[] password, byte[] salt, int iterations, int length) {
        if (iterations < 1 || length < 1) {
            throw new IllegalArgumentException("iterations and length must be positive");
        }
        Mac mac = hmacSha256(password);
        byte[] derived = new byte[length];
        int blocks = (length + BLOCK_LENGTH - 1) / BLOCK_LENGTH;
        for (int block = 1; block <= blocks; block++) {
            mac.update(salt);
            mac.update(new byte[] {(byte) (block >>> 24), (byte) (block >>> 16), (byte) (block >>> 8), (byte) block});
            byte[] u = mac.doFinal();
            byte[] t = u.clone();
            for (int i = 1; i < iterations; i++) {
                u = mac.doFinal(u);
                for (int j = 0; j < t.length; j++) {
                    t[j] ^= u[j];
                }
            }
            int offset = (block - 1) * BLOCK_LENGTH;
            System.arraycopy(t, 0, derived, offset, Math.min(BLOCK_LENGTH, length - offset));
        }
        return derived;
    }

    /**
     * Returns a new HMAC-SHA-256 instance keyed with {@code key}. {@link Mac} is not thread-safe, so each use gets
     * its own.
     *
     * @param key the HMAC key; not empty
     * @return the initialised {@link Mac}
     * @throws IllegalStateException if the platform lacks HMAC-SHA-256, which every Java platform must provide
     */
    static Mac hmacSha256(byte[] key) {
        try {
            Mac mac = Mac.getInstance(HMAC_SHA_256);
            mac.init(new SecretKeySpec(key, HMAC_SHA_256));
            return mac;
        } catch (NoSuchAlgorithmException | InvalidKeyException e) {
            throw new IllegalStateException("HMAC-SHA-256 is unavailable", e);
        }
    }
}
