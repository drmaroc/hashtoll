/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring.sample;

import com.drmaroc.hashtoll.spring.HashtollRequired;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * A small application protecting a few endpoints with {@link HashtollRequired}, as a consumer would. No database here:
 * the JDBC store has its own test against PostgreSQL.
 */
@SpringBootApplication(excludeName = "org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration")
public class SampleApplication {

    /** The application's clock, fixed for the tests; the starter uses it. */
    public static final String NOW_PROPERTY = "sample.now";

    @Bean
    Clock clock(org.springframework.core.env.Environment environment) {
        long now = environment.getRequiredProperty(NOW_PROPERTY, Long.class);
        return Clock.fixed(Instant.ofEpochSecond(now), ZoneOffset.UTC);
    }

    @Bean
    MeterRegistry meterRegistry() {
        return new SimpleMeterRegistry();
    }

    /** Handlers with and without the guard. */
    @RestController
    static class Endpoints {

        @PostMapping("/json")
        @HashtollRequired
        Map<String, Object> json(@RequestBody Map<String, Object> body) {
            return body; // echoes the body, to show the handler receives it intact
        }

        @PostMapping("/form")
        @HashtollRequired
        String form(@RequestParam("name") String name) {
            return "form " + name;
        }

        @PostMapping("/optional-body")
        @HashtollRequired
        String optionalBody(@RequestBody(required = false) String body) {
            return "ran";
        }

        @PostMapping("/no-body")
        @HashtollRequired
        String noBody() {
            return "ran";
        }

        @PostMapping("/plain")
        String plain() {
            return "plain";
        }
    }

    /** The guard on a class: every handler of it is protected. */
    @RestController
    @HashtollRequired
    static class GuardedClass {

        @PostMapping("/class-level")
        String classLevel() {
            return "ran";
        }
    }
}
