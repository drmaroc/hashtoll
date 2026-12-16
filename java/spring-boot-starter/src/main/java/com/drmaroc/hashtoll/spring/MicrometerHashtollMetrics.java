/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import com.drmaroc.hashtoll.Outcome;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.Locale;
import org.springframework.beans.factory.ObjectProvider;

/**
 * {@link HashtollMetrics} on the application's {@code MeterRegistry}. Loaded only when Micrometer is present.
 *
 * <p>The registry is looked up at each count rather than at startup, so no ordering between auto-configurations is
 * needed; with no registry, nothing is counted.
 */
final class MicrometerHashtollMetrics implements HashtollMetrics {

    private final ObjectProvider<MeterRegistry> registry;

    /**
     * @param registry the application's registry, if any
     */
    MicrometerHashtollMetrics(ObjectProvider<MeterRegistry> registry) {
        this.registry = registry;
    }

    @Override
    public void issued() {
        registry.ifAvailable(r -> r.counter(ISSUED).increment());
    }

    @Override
    public void checked(Outcome outcome) {
        registry.ifAvailable(r -> r.counter(CHECKED, "outcome", outcome.name().toLowerCase(Locale.ROOT)).increment());
    }

    @Override
    public void failed() {
        registry.ifAvailable(r -> r.counter(CHECKED, "outcome", "error").increment());
    }
}
