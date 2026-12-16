/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.drmaroc.hashtoll.Answers;
import com.drmaroc.hashtoll.Challenge;
import com.drmaroc.hashtoll.Challenges;
import com.drmaroc.hashtoll.InMemoryUsedAnswers;
import com.drmaroc.hashtoll.Outcome;
import com.drmaroc.hashtoll.Settings;
import com.drmaroc.hashtoll.SigningKey;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.Timeout.ThreadMode;

/** A wrong derivation never matches a prefix, so every test fails at a timeout instead of searching 2^32 counters. */
@Timeout(value = 1, unit = TimeUnit.MINUTES, threadMode = ThreadMode.SEPARATE_THREAD)
class HashtollSolverTest {

    private static final Path CASES = Path.of("../../protocol/test-cases");

    private static final String KEY = "hashtoll-test-key-published-never-use-outside-tests";
    private static final String OTHER_KEY = "another-key-of-at-least-thirty-two-bytes-for-tests";

    private static final Clock NOW = Clock.fixed(Instant.ofEpochSecond(1_767_225_600L), ZoneOffset.UTC);

    @Test
    void freshAnswersAreAcceptedOnceWithTheDefaults() {
        Answers answers = answers(KEY, Settings.DEFAULTS, NOW);
        String answer = HashtollSolver.fresh(KEY, NOW);

        assertThat(answers.check(answer)).isEqualTo(Outcome.ACCEPTED);
        assertThat(answers.check(answer)).isEqualTo(Outcome.REFUSED_REUSED);
    }

    @Test
    void freshAnswersPassAMinimumTimeOfMinutes() {
        Settings slow = Settings.DEFAULTS.withMinimumTime(Duration.ofMinutes(4));

        assertThat(answers(KEY, slow, NOW).check(HashtollSolver.fresh(KEY, NOW))).isEqualTo(Outcome.ACCEPTED);
    }

    @Test
    void freshAnswersWithTheSystemClockAreAccepted() {
        Clock system = Clock.systemUTC();

        assertThat(answers(KEY, Settings.DEFAULTS, system).check(HashtollSolver.fresh(KEY)))
                .isEqualTo(Outcome.ACCEPTED);
        assertThat(answers(KEY, Settings.DEFAULTS, system).check(HashtollSolver.fresh(SigningKey.of(KEY))))
                .isEqualTo(Outcome.ACCEPTED);
    }

    @Test
    void freshAnswersStayValidLongerThanTheServersExpiry() {
        Clock later = Clock.offset(NOW, Duration.ofMinutes(50));

        assertThat(answers(KEY, Settings.DEFAULTS, later).check(HashtollSolver.fresh(KEY, NOW)))
                .isEqualTo(Outcome.ACCEPTED);
    }

    @Test
    void freshAnswersWithAnotherKeyAreRefused() {
        assertThat(answers(KEY, Settings.DEFAULTS, NOW).check(HashtollSolver.fresh(OTHER_KEY, NOW)))
                .isEqualTo(Outcome.REFUSED_SIGNATURE);
    }

    @Test
    void refusesAShortKeyAsTheCoreDoes() {
        assertThatThrownBy(() -> HashtollSolver.fresh("too short")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void solvesChallengesIssuedWithOtherSettings() {
        Settings settings = Settings.DEFAULTS.withCost(100).withCounterRange(200, 300);
        Clock issued = Clock.offset(NOW, Duration.ofSeconds(-10));
        Challenge challenge = new Challenges(SigningKey.of(KEY), settings, issued).issue();

        assertThat(answers(KEY, settings, NOW).check(HashtollSolver.solve(challenge))).isEqualTo(Outcome.ACCEPTED);
    }

    /**
     * The shared case {@code valid.json}, solved from counter 0: the same counter and derived key as the browser's.
     * One case only: at the protocol's defaults each takes seconds.
     */
    @Test
    void findsTheSharedCasesSolution() throws IOException {
        String answer = decode(member(read("valid.json"), "answer"));
        Challenge challenge = new Challenge(Integer.parseInt(number(answer, "cost")),
                Long.parseLong(number(answer, "issuedAt")), Long.parseLong(number(answer, "expiresAt")),
                member(answer, "keyPrefix"), member(answer, "nonce"), member(answer, "salt"),
                member(answer, "signature"));

        String solved = decode(HashtollSolver.solve(challenge));

        assertThat(number(solved, "counter")).isEqualTo(number(answer, "counter"));
        assertThat(member(solved, "derivedKey")).isEqualTo(member(answer, "derivedKey"));
        assertThat(solved).startsWith("{\"challenge\":" + challenge.toJson());
    }

    private static Answers answers(String key, Settings settings, Clock clock) {
        return new Answers(SigningKey.of(key), settings, clock, new InMemoryUsedAnswers(100, clock));
    }

    private static String read(String name) throws IOException {
        return Files.readString(CASES.resolve(name), StandardCharsets.UTF_8);
    }

    private static String decode(String base64) {
        return new String(Base64.getDecoder().decode(base64), StandardCharsets.UTF_8);
    }

    private static String member(String json, String name) {
        Matcher m = Pattern.compile("\"" + name + "\": ?\"([^\"]*)\"").matcher(json);
        assertThat(m.find()).as("member %s", name).isTrue();
        return m.group(1);
    }

    private static String number(String json, String name) {
        Matcher m = Pattern.compile("\"" + name + "\": ?([0-9]+)").matcher(json);
        assertThat(m.find()).as("member %s", name).isTrue();
        return m.group(1);
    }
}
