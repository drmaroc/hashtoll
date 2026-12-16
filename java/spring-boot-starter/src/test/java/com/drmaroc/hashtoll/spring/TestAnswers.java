/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import com.drmaroc.hashtoll.Challenge;
import com.drmaroc.hashtoll.Challenges;
import com.drmaroc.hashtoll.Settings;
import com.drmaroc.hashtoll.SigningKey;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.HexFormat;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Answers for tests, made with the protocol's published test key and solved the way the browser does.
 *
 * <p>The application under test runs with {@link #KEY} and a clock fixed at {@link #NOW}, the time of the shared
 * case {@code valid.json}, whose answer {@link #SHARED_VALID_ANSWER} is accepted once.
 */
final class TestAnswers {

    private static final Path CASES = Path.of("../../protocol/test-cases");

    /** The protocol's published test key, from the shared cases. */
    static final String KEY = member(read("valid.json"), "key");

    /** The time the shared case {@code valid.json} is checked at. */
    static final long NOW = Long.parseLong(number(read("valid.json"), "now"));

    /** The shared case's valid answer. */
    static final String SHARED_VALID_ANSWER = member(read("valid.json"), "answer");

    private static final HexFormat HEX = HexFormat.of();

    private TestAnswers() {
    }

    /** A fresh valid answer: a cheap challenge issued 10 seconds before {@link #NOW}, then solved. */
    static String fresh() {
        Settings cheap = Settings.DEFAULTS.withCost(10).withCounterRange(0, 50);
        Clock issued = Clock.fixed(Instant.ofEpochSecond(NOW - 10), ZoneOffset.UTC);
        return solve(new Challenges(SigningKey.of(KEY), cheap, issued).issue());
    }

    /** What a client does: find the counter, then send base64(JSON) of the challenge and its solution. */
    static String solve(Challenge challenge) {
        byte[] nonce = HEX.parseHex(challenge.nonce());
        byte[] salt = HEX.parseHex(challenge.salt());
        for (int counter = 0; ; counter++) {
            byte[] password = ByteBuffer.allocate(nonce.length + 4).put(nonce).putInt(counter).array();
            String derived = HEX.formatHex(pbkdf2(password, salt, challenge.cost()));
            if (derived.startsWith(challenge.keyPrefix())) {
                String json = "{\"challenge\":" + challenge.toJson() + ",\"solution\":{\"counter\":" + counter
                        + ",\"derivedKey\":\"" + derived + "\",\"time\":3.5}}";
                return Base64.getEncoder().encodeToString(json.getBytes(StandardCharsets.UTF_8));
            }
        }
    }

    /** PBKDF2-HMAC-SHA-256, one 32-byte block, over raw password bytes. */
    private static byte[] pbkdf2(byte[] password, byte[] salt, int iterations) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(password, "HmacSHA256"));
            mac.update(salt);
            byte[] u = mac.doFinal(new byte[] {0, 0, 0, 1});
            byte[] t = u.clone();
            for (int i = 1; i < iterations; i++) {
                u = mac.doFinal(u);
                for (int j = 0; j < t.length; j++) {
                    t[j] ^= u[j];
                }
            }
            return t;
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String read(String name) {
        try {
            return Files.readString(CASES.resolve(name), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static String member(String json, String name) {
        Matcher m = Pattern.compile("\"" + name + "\": \"([^\"]*)\"").matcher(json);
        if (!m.find()) {
            throw new IllegalStateException("no " + name);
        }
        return m.group(1);
    }

    private static String number(String json, String name) {
        Matcher m = Pattern.compile("\"" + name + "\": ([0-9]+)").matcher(json);
        if (!m.find()) {
            throw new IllegalStateException("no " + name);
        }
        return m.group(1);
    }
}
