/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll;

import static com.drmaroc.hashtoll.ProtocolCasesTest.clockAt;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import org.junit.jupiter.api.Test;

class BuildingBlocksTest {

    @Test
    void pbkdf2MatchesTheJdkForAsciiPasswordsAndRfc7914() throws Exception {
        // For ASCII passwords the JDK's implementation applies, so the two must agree.
        char[] password = "password".toCharArray();
        byte[] salt = "salt".getBytes(StandardCharsets.US_ASCII);
        byte[] jdk = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
                .generateSecret(new PBEKeySpec(password, salt, 4096, 40 * 8))
                .getEncoded();
        assertThat(Pbkdf2.derive("password".getBytes(StandardCharsets.US_ASCII), salt, 4096, 40)).isEqualTo(jdk);

        // RFC 7914, section 11: PBKDF2-HMAC-SHA256 (P="passwd", S="salt", c=1, dkLen=64).
        assertThat(Hex.of(Pbkdf2.derive("passwd".getBytes(StandardCharsets.US_ASCII), salt, 1, 64))).isEqualTo(
                "55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc"
                        + "49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783");
    }

    @Test
    void jsonKeepsNumberLiteralsAndRefusesDuplicatesAndTrailingText() {
        Map<?, ?> parsed = (Map<?, ?>) Json.parse(" {\"a\":[1,-2.5e3,\"x\\u0041\\n\",true,null]} ");
        List<?> a = (List<?>) parsed.get("a");
        assertThat(a.get(0)).isEqualTo(new Json.Number("1"));
        assertThat(((Json.Number) a.get(0)).isPlainInteger()).isTrue();
        assertThat(((Json.Number) a.get(1)).isPlainInteger()).isFalse();
        assertThat(a.get(2)).isEqualTo("xA\n");
        assertThat(a.get(3)).isEqualTo(Boolean.TRUE);
        assertThat(a.get(4)).isSameAs(Json.NULL);

        for (String bad : List.of("{\"a\":1,\"a\":2}", "{} x", "[1,]", "01", "\"\u0001\"", "[".repeat(40))) {
            assertThatThrownBy(() -> Json.parse(bad)).as(bad).isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void signingKeyRefusesShortKeysWithoutRevealingThem() {
        assertThatThrownBy(() -> SigningKey.of("short-secret"))
                .isInstanceOf(IllegalArgumentException.class)
                .message().doesNotContain("short-secret");
        assertThat(SigningKey.of("x".repeat(32)).toString()).doesNotContain("x".repeat(32));
    }

    @Test
    void settingsRefuseImpossibleValues() {
        assertThatThrownBy(() -> Settings.DEFAULTS.withCost(0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> Settings.DEFAULTS.withCounterRange(10, 5))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> Settings.DEFAULTS.withCounterRange(0, Settings.MAX_COUNTER + 1))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> Settings.DEFAULTS.withMinimumTime(Duration.ofMinutes(10)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(Settings.DEFAULTS.withMinimumTime(Duration.ZERO).minimumTime()).isZero();
    }

    @Test
    void inMemoryStoreForgetsChallengesOnlyAGraceAfterTheyExpire() {
        InMemoryUsedAnswers used = new InMemoryUsedAnswers(clockAt(100));
        assertThat(used.markUsed("a", Instant.ofEpochSecond(100))).isTrue();
        assertThat(used.markUsed("b", Instant.ofEpochSecond(200))).isTrue();
        assertThat(used.markUsed("a", Instant.ofEpochSecond(100))).isFalse();

        // An answer to "a" is still accepted at 100.9 s: its mark must survive a purge then, and for the grace.
        used.purgeExpired(Instant.ofEpochSecond(100, 900_000_000));
        used.purgeExpired(Instant.ofEpochSecond(100).plus(UsedAnswers.PURGE_GRACE));
        assertThat(used.size()).isEqualTo(2);
        used.purgeExpired(Instant.ofEpochSecond(101).plus(UsedAnswers.PURGE_GRACE));
        assertThat(used.size()).isEqualTo(1);
    }

    @Test
    void fullInMemoryStorePurgesExpiredBeforeRefusing() {
        InMemoryUsedAnswers used = new InMemoryUsedAnswers(1, clockAt(100 + 61));
        assertThat(used.markUsed("a", Instant.ofEpochSecond(100))).isTrue();
        assertThat(used.markUsed("b", Instant.ofEpochSecond(200))).isTrue();
        assertThat(used.markUsed("c", Instant.ofEpochSecond(200))).isFalse();
    }
}
