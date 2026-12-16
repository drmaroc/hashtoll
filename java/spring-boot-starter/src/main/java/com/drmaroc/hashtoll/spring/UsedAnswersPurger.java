/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import com.drmaroc.hashtoll.UsedAnswers;
import java.time.Clock;
import java.time.Duration;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.apache.commons.logging.Log;
import org.apache.commons.logging.LogFactory;
import org.springframework.context.SmartLifecycle;

/**
 * Forgets expired used challenges every {@code hashtoll.purge-interval}, on one daemon thread of its own, so the
 * application needs no scheduling set up. Stores keep each mark {@link UsedAnswers#PURGE_GRACE} past its expiry, so
 * purging never changes which answers are accepted: it only keeps the store small.
 */
final class UsedAnswersPurger implements SmartLifecycle {

    private static final Log LOG = LogFactory.getLog(UsedAnswersPurger.class);

    private final UsedAnswers used;
    private final Clock clock;
    private final Duration interval;
    private ScheduledExecutorService scheduler;

    /**
     * @param used     the store to purge
     * @param clock    the clock giving "now"
     * @param interval the time between two purges; at least one second
     */
    UsedAnswersPurger(UsedAnswers used, Clock clock, Duration interval) {
        if (interval.toSeconds() < 1) {
            throw new IllegalArgumentException("hashtoll.purge-interval must be at least 1 second");
        }
        this.used = used;
        this.clock = clock;
        this.interval = interval;
    }

    @Override
    public synchronized void start() {
        scheduler = Executors.newSingleThreadScheduledExecutor(runnable -> {
            Thread thread = new Thread(runnable, "hashtoll-purge");
            thread.setDaemon(true);
            return thread;
        });
        long millis = interval.toMillis();
        scheduler.scheduleWithFixedDelay(this::purge, millis, millis, TimeUnit.MILLISECONDS);
    }

    /** Purges once; a failure is logged and retried at the next interval. */
    void purge() {
        try {
            used.purgeExpired(clock.instant());
        } catch (RuntimeException e) {
            LOG.warn("hashtoll: purging expired used challenges failed; retrying in " + interval, e);
        }
    }

    @Override
    public synchronized void stop() {
        if (scheduler != null) {
            scheduler.shutdownNow();
            scheduler = null;
        }
    }

    @Override
    public synchronized boolean isRunning() {
        return scheduler != null;
    }
}
