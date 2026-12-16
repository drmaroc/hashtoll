/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import com.drmaroc.hashtoll.InMemoryUsedAnswers;
import com.drmaroc.hashtoll.Settings;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.util.unit.DataSize;

/**
 * The {@code hashtoll.*} settings.
 *
 * <p>Only {@code hashtoll.key} is required; everything else has the protocol's default:
 *
 * <pre>
 * hashtoll.key=${HASHTOLL_KEY}          # at least 32 bytes, from the environment or a secret store
 * hashtoll.store=jdbc                   # when several instances check answers
 * </pre>
 *
 * <p>{@link #toString()} never reveals the keys.
 *
 * @param enabled       whether the starter is on; {@code false} turns off the endpoint and the guard, so endpoints
 *                      marked {@link HashtollRequired} are no longer protected. Default {@code true}
 * @param key           the signing key, at least 32 bytes in UTF-8; required when enabled. Every instance that
 *                      issues or checks challenges needs the same key
 * @param previousKey   a key being retired, still accepted for challenges it signed; keep it one {@code expiry}
 *                      after switching to a new key, then remove it. Default none
 * @param cost          PBKDF2 iterations per try. Default 5 000
 * @param counterMin    the smallest secret counter. Default 5 000
 * @param counterMax    the largest secret counter. Default 10 000
 * @param expiry        how long a challenge can be answered. Default 10 minutes
 * @param minimumTime   how soon after issue an answer is accepted at the earliest; {@code 0} turns the check off.
 *                      Default 3 seconds
 * @param challengePath the path of the challenge endpoint ({@code GET}). Default {@code /hashtoll/challenge}
 * @param header        the request header that may carry the answer. Default {@code Hashtoll}
 * @param field         the form field, or top-level JSON member of the request body, that may carry the answer.
 *                      Default {@code hashtoll}
 * @param maxBodySize   the largest JSON body read to find the answer, when no header carries it: a larger body is
 *                      refused without being read. Send the answer in the header for larger bodies. Default 64 KB
 * @param store         where used challenges are remembered. Default {@link Store#MEMORY}
 * @param purgeInterval how often expired used challenges are forgotten. Default 1 minute
 * @param memory        settings of the {@link Store#MEMORY} store
 * @param jdbc          settings of the {@link Store#JDBC} store
 */
@ConfigurationProperties("hashtoll")
public record HashtollProperties(
        @DefaultValue("true") boolean enabled,
        String key,
        String previousKey,
        @DefaultValue("5000") int cost,
        @DefaultValue("5000") long counterMin,
        @DefaultValue("10000") long counterMax,
        @DefaultValue("10m") Duration expiry,
        @DefaultValue("3s") Duration minimumTime,
        @DefaultValue("/hashtoll/challenge") String challengePath,
        @DefaultValue("Hashtoll") String header,
        @DefaultValue("hashtoll") String field,
        @DefaultValue("64KB") DataSize maxBodySize,
        @DefaultValue("memory") Store store,
        @DefaultValue("1m") Duration purgeInterval,
        @DefaultValue Memory memory,
        @DefaultValue Jdbc jdbc) {

    /**
     * Returns the core's settings made from these properties.
     *
     * @return the settings
     * @throws IllegalArgumentException if a value is outside the limits {@link Settings} gives
     */
    public Settings settings() {
        return new Settings(cost, counterMin, counterMax, expiry, minimumTime);
    }

    /**
     * Describes the settings without the keys, so they can be logged safely.
     *
     * @return the settings, with {@code key} and {@code previousKey} shown only as set or not
     */
    @Override
    public String toString() {
        return "HashtollProperties[enabled=" + enabled
                + ", key=" + (key == null ? "unset" : "[redacted]")
                + ", previousKey=" + (previousKey == null ? "unset" : "[redacted]")
                + ", cost=" + cost + ", counterMin=" + counterMin + ", counterMax=" + counterMax
                + ", expiry=" + expiry + ", minimumTime=" + minimumTime + ", challengePath=" + challengePath
                + ", header=" + header + ", field=" + field + ", maxBodySize=" + maxBodySize + ", store=" + store
                + ", purgeInterval=" + purgeInterval + ", memory=" + memory + ", jdbc=" + jdbc + "]";
    }

    /** Where used challenges are remembered. */
    public enum Store {

        /**
         * In this process's memory ({@link InMemoryUsedAnswers}): for an application running one instance. Lost on
         * restart.
         */
        MEMORY,

        /**
         * In a database table ({@link JdbcUsedAnswers}), shared by every instance. Needs {@code spring-jdbc} and a
         * {@code DataSource}, and the table: see {@link JdbcUsedAnswers}.
         */
        JDBC
    }

    /**
     * Settings of the in-memory store.
     *
     * @param maxSize the most used challenges remembered; when full, answers are refused. Default 100 000
     */
    public record Memory(@DefaultValue("100000") int maxSize) {
    }

    /**
     * Settings of the JDBC store.
     *
     * @param table the table's name, optionally qualified by its schema. Default {@code hashtoll_used_answer}
     */
    public record Jdbc(@DefaultValue("hashtoll_used_answer") String table) {
    }
}
