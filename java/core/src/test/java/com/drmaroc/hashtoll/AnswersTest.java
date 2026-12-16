/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll;

import static com.drmaroc.hashtoll.ProtocolCasesTest.clockAt;
import static com.drmaroc.hashtoll.ProtocolCasesTest.number;
import static com.drmaroc.hashtoll.ProtocolCasesTest.read;
import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class AnswersTest {

    private static final Path CASES = Path.of("../../protocol/test-cases");
    private static final SigningKey KEY = SigningKey.of("a-key-for-these-tests-only-at-least-32-bytes");
    private static final SigningKey OLD_KEY = SigningKey.of("an-older-key-being-rotated-out-32-bytes-long");

    /** Which check refuses each shared case: the protocol's order, made visible. */
    @ParameterizedTest
    @CsvSource({
        "valid, ACCEPTED",
        "valid-at-minimum-time, ACCEPTED",
        "valid-at-expiry, ACCEPTED",
        "valid-without-time, ACCEPTED",
        "too-fast, REFUSED_TOO_FAST",
        "expired, REFUSED_EXPIRED",
        "reused, REFUSED_REUSED",
        "tampered-derived-key, REFUSED_WORK",
        "wrong-counter, REFUSED_WORK",
        "forged-signature, REFUSED_SIGNATURE",
        "signed-with-other-key, REFUSED_SIGNATURE",
        "missing-signature, REFUSED_MALFORMED",
        "unknown-algorithm, REFUSED_ALGORITHM",
        "unknown-parameter, REFUSED_MALFORMED",
        "missing-issued-at, REFUSED_MALFORMED",
        "counter-too-large, REFUSED_MALFORMED",
        "counter-negative, REFUSED_MALFORMED",
        "counter-fraction, REFUSED_MALFORMED",
        "counter-exponent, REFUSED_MALFORMED",
        "derived-key-uppercase, REFUSED_MALFORMED",
        "empty, REFUSED_MALFORMED",
        "not-base64, REFUSED_MALFORMED",
        "not-json, REFUSED_MALFORMED",
        "json-array, REFUSED_MALFORMED",
        "test-mode, REFUSED_MALFORMED",
    })
    void refusesEachCaseAtTheExpectedCheck(String name, Outcome expected) throws IOException {
        Map<String, Object> c = read(CASES.resolve(name + ".json"));
        Clock clock = clockAt(number(c.get("now")));
        InMemoryUsedAnswers used = new InMemoryUsedAnswers(clock);
        for (Object signature : (List<?>) c.get("used")) {
            used.markUsed((String) signature, Instant.MAX);
        }
        Answers answers = new Answers(SigningKey.of((String) c.get("key")),
                Settings.DEFAULTS.withMinimumTime(Duration.ofSeconds(number(c.get("minimumSeconds")))), clock, used);

        assertThat(answers.check((String) c.get("answer"))).isEqualTo(expected);
    }

    @Test
    void acceptsAnAnswerToItsOwnChallengeOnce() {
        Settings settings = fastSettings();
        Clock issuedClock = clockAt(1_800_000_000L);
        Challenge challenge = new Challenges(KEY, settings, issuedClock).issue();
        String answer = solve(challenge);
        Answers answers = new Answers(KEY, settings, clockAt(1_800_000_005L), new InMemoryUsedAnswers(issuedClock));

        assertThat(answers.check(answer)).isEqualTo(Outcome.ACCEPTED);
        assertThat(answers.check(answer)).isEqualTo(Outcome.REFUSED_REUSED);
    }

    @Test
    void acceptsConcurrentCopiesOfOneAnswerOnce() throws Exception {
        Settings settings = fastSettings();
        Clock clock = clockAt(1_800_000_000L);
        Challenge challenge = new Challenges(KEY, settings, clock).issue();
        String answer = solve(challenge);
        Answers answers = new Answers(KEY, settings, clockAt(1_800_000_005L), new InMemoryUsedAnswers(clock));

        int threads = 32;
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Outcome>> results = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(threads)) {
            for (int i = 0; i < threads; i++) {
                Callable<Outcome> task = () -> {
                    start.await();
                    return answers.check(answer);
                };
                results.add(pool.submit(task));
            }
            start.countDown();
            int accepted = 0;
            for (Future<Outcome> result : results) {
                if (result.get().accepted()) {
                    accepted++;
                }
            }
            assertThat(accepted).isEqualTo(1);
        }
    }

    @Test
    void acceptsChallengesSignedWithThePreviousKeyDuringRotation() {
        Settings settings = fastSettings();
        Clock clock = clockAt(1_800_000_000L);
        String answer = solve(new Challenges(OLD_KEY, settings, clock).issue());
        Clock later = clockAt(1_800_000_005L);

        assertThat(new Answers(KEY, settings, later, new InMemoryUsedAnswers(clock)).check(answer))
                .isEqualTo(Outcome.REFUSED_SIGNATURE);
        assertThat(new Answers(KEY, OLD_KEY, settings, later, new InMemoryUsedAnswers(clock)).check(answer))
                .isEqualTo(Outcome.ACCEPTED);
    }

    @Test
    void refusesMissingAndOverlongFieldsUnread() {
        Answers answers = new Answers(KEY, fastSettings(), clockAt(0), new InMemoryUsedAnswers(clockAt(0)));

        assertThat(answers.check(null)).isEqualTo(Outcome.REFUSED_MALFORMED);
        assertThat(answers.check("A".repeat(Answers.MAX_FIELD_LENGTH + 4))).isEqualTo(Outcome.REFUSED_MALFORMED);
    }

    @Test
    void refusesWhenTheStoreOfUsedChallengesIsFull() {
        Settings settings = fastSettings();
        Clock clock = clockAt(1_800_000_000L);
        Challenges challenges = new Challenges(KEY, settings, clock);
        InMemoryUsedAnswers used = new InMemoryUsedAnswers(1, clock);
        Answers answers = new Answers(KEY, settings, clockAt(1_800_000_005L), used);

        assertThat(answers.check(solve(challenges.issue()))).isEqualTo(Outcome.ACCEPTED);
        assertThat(answers.check(solve(challenges.issue()))).isEqualTo(Outcome.REFUSED_REUSED);
    }

    /** Cheap settings, so a test solves a challenge in milliseconds. */
    private static Settings fastSettings() {
        return Settings.DEFAULTS.withCost(10).withCounterRange(0, 50);
    }

    /** What a client does: find the counter, then send base64(JSON) of the challenge and solution. */
    private static String solve(Challenge challenge) {
        byte[] nonce = Hex.parse(challenge.nonce());
        byte[] salt = Hex.parse(challenge.salt());
        for (long counter = 0; counter <= Settings.MAX_COUNTER; counter++) {
            String derived = Hex.of(Challenges.deriveKey(nonce, salt, counter, challenge.cost()));
            if (derived.startsWith(challenge.keyPrefix())) {
                String json = "{\"challenge\":" + challenge.toJson()
                        + ",\"solution\":{\"counter\":" + counter + ",\"derivedKey\":\"" + derived + "\",\"time\":12.5}}";
                return Base64.getEncoder().encodeToString(json.getBytes(StandardCharsets.UTF_8));
            }
        }
        throw new AssertionError("no counter solves the challenge");
    }
}
