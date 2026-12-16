/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

/** Runs every case of {@code protocol/test-cases/}, shared with the TypeScript packages. */
class ProtocolCasesTest {

    private static final Path CASES = Path.of("../../protocol/test-cases");

    @Test
    void issuesExactlyTheChallengeOfTheIssueCase() throws IOException {
        Map<String, Object> c = read(CASES.resolve("issue.json"));
        Map<String, Object> settings = map(c.get("settings"));
        Settings s = Settings.DEFAULTS
                .withCost((int) number(settings.get("cost")))
                .withExpiry(Duration.ofSeconds(number(settings.get("expirySeconds"))));
        Challenges challenges = new Challenges(SigningKey.of((String) c.get("key")), s, clockAt(number(c.get("now"))));

        Challenge challenge = challenges.issue(Hex.parse((String) c.get("nonce")), Hex.parse((String) c.get("salt")),
                number(c.get("counter")));

        String canonical = (String) c.get("expectedCanonicalJson");
        assertThat(challenge.canonicalParameters()).isEqualTo(canonical);
        assertThat(challenge.signature()).isEqualTo(map(c.get("expected")).get("signature"));
        assertThat(challenge.toJson())
                .isEqualTo("{\"parameters\":" + canonical + ",\"signature\":\"" + challenge.signature() + "\"}");
        assertThat(Hex.of(Challenges.deriveKey(Hex.parse(challenge.nonce()), Hex.parse(challenge.salt()),
                number(c.get("counter")), challenge.cost())))
                .isEqualTo(c.get("expectedDerivedKey"));
    }

    @TestFactory
    Stream<DynamicTest> checksEveryAnswerCase() throws IOException {
        List<Path> files;
        try (Stream<Path> list = Files.list(CASES)) {
            files = list.filter(p -> p.toString().endsWith(".json"))
                    .filter(p -> !p.getFileName().toString().equals("issue.json"))
                    .sorted()
                    .toList();
        }
        assertThat(files).hasSizeGreaterThan(20);
        return files.stream().map(file -> DynamicTest.dynamicTest(file.getFileName().toString(), () -> {
            Map<String, Object> c = read(file);
            Clock clock = clockAt(number(c.get("now")));
            InMemoryUsedAnswers used = new InMemoryUsedAnswers(clock);
            for (Object signature : (List<?>) c.get("used")) {
                used.markUsed((String) signature, Instant.MAX);
            }
            Settings settings = Settings.DEFAULTS.withMinimumTime(Duration.ofSeconds(number(c.get("minimumSeconds"))));
            Answers answers = new Answers(SigningKey.of((String) c.get("key")), settings, clock, used);

            Outcome outcome = answers.check((String) c.get("answer"));

            assertThat(outcome.accepted() ? "accepted" : "refused")
                    .as("%s: %s (outcome %s)", file.getFileName(), c.get("description"), outcome)
                    .isEqualTo(c.get("expected"));
        }));
    }

    static Map<String, Object> read(Path file) throws IOException {
        return map(Json.parse(Files.readString(file, StandardCharsets.UTF_8)));
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> map(Object value) {
        return (Map<String, Object>) value;
    }

    static long number(Object value) {
        return Long.parseLong(((Json.Number) value).literal());
    }

    static Clock clockAt(long epochSecond) {
        return Clock.fixed(Instant.ofEpochSecond(epochSecond), ZoneOffset.UTC);
    }
}
