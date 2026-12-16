/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import com.drmaroc.hashtoll.test.HashtollSolver;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Answers for tests, made with the protocol's published test key by {@link HashtollSolver}.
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

    private TestAnswers() {
    }

    /** A fresh valid answer for an application whose clock is fixed at {@link #NOW}. */
    static String fresh() {
        return HashtollSolver.fresh(KEY, Clock.fixed(Instant.ofEpochSecond(NOW), ZoneOffset.UTC));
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
