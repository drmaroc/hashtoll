/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll;

import java.util.HexFormat;

/** Lowercase hexadecimal, the only form the protocol uses for bytes. */
final class Hex {

    private static final HexFormat LOWER = HexFormat.of();

    private Hex() {
    }

    /**
     * Encodes bytes.
     *
     * @param bytes the bytes
     * @return two lowercase hex characters per byte
     */
    static String of(byte[] bytes) {
        return LOWER.formatHex(bytes);
    }

    /**
     * Tells whether a value is exactly {@code length} lowercase hex characters. Uppercase is refused: the protocol
     * writes lowercase only, and accepting both would give one value two spellings.
     *
     * @param value  the text to test
     * @param length the number of characters required
     * @return whether it matches
     */
    static boolean isLowerHex(String value, int length) {
        if (value.length() != length) {
            return false;
        }
        for (int i = 0; i < length; i++) {
            char c = value.charAt(i);
            if (!(c >= '0' && c <= '9' || c >= 'a' && c <= 'f')) {
                return false;
            }
        }
        return true;
    }

    /**
     * Decodes hex already checked with {@link #isLowerHex}.
     *
     * @param hex an even number of hex characters
     * @return the bytes
     * @throws IllegalArgumentException if {@code hex} is not hex
     */
    static byte[] parse(String hex) {
        return LOWER.parseHex(hex);
    }
}
