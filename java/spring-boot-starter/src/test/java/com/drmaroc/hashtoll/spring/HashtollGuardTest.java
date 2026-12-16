/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.drmaroc.hashtoll.Answers;
import com.drmaroc.hashtoll.Challenges;
import com.drmaroc.hashtoll.Outcome;
import com.drmaroc.hashtoll.Settings;
import com.drmaroc.hashtoll.SigningKey;
import com.drmaroc.hashtoll.UsedAnswers;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class HashtollGuardTest {

    private static final Clock NOW = Clock.fixed(Instant.ofEpochSecond(TestAnswers.NOW), ZoneOffset.UTC);

    @Test
    void refusesWhenTheStoreFailsAsItRefusesAnyOtherAnswer() {
        UsedAnswers broken = new UsedAnswers() {
            @Override
            public boolean markUsed(String signature, Instant expiresAt) {
                throw new IllegalStateException("database unreachable");
            }

            @Override
            public void purgeExpired(Instant now) {
            }
        };
        RecordingMetrics metrics = new RecordingMetrics();
        HashtollGuard guard = guard(broken, metrics);

        // A correctly solved answer reaches the store; a forged one does not. Both must be refused the same way.
        assertThatThrownBy(() -> guard.require(TestAnswers.fresh()))
                .isExactlyInstanceOf(HashtollRefusedException.class);
        assertThatThrownBy(() -> guard.require("forged"))
                .isExactlyInstanceOf(HashtollRefusedException.class);
        assertThat(metrics.events).containsExactly("error", "REFUSED_MALFORMED");
    }

    private static HashtollGuard guard(UsedAnswers used, HashtollMetrics metrics) {
        SigningKey key = SigningKey.of(TestAnswers.KEY);
        return new HashtollGuard(new Challenges(key, Settings.DEFAULTS, NOW),
                new Answers(key, Settings.DEFAULTS, NOW, used), metrics);
    }

    private static final class RecordingMetrics implements HashtollMetrics {

        final List<String> events = new ArrayList<>();

        @Override
        public void issued() {
            events.add("issued");
        }

        @Override
        public void checked(Outcome outcome) {
            events.add(outcome.name());
        }

        @Override
        public void failed() {
            events.add("error");
        }
    }
}
