/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import com.drmaroc.hashtoll.Answers;
import com.drmaroc.hashtoll.Challenges;
import com.drmaroc.hashtoll.InMemoryUsedAnswers;
import com.drmaroc.hashtoll.SigningKey;
import com.drmaroc.hashtoll.UsedAnswers;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Clock;
import java.util.Locale;
import javax.sql.DataSource;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.function.RouterFunction;
import org.springframework.web.servlet.function.RouterFunctions;
import org.springframework.web.servlet.function.ServerResponse;

/**
 * Auto-configuration of hashtoll: on unless {@code hashtoll.enabled=false}.
 *
 * <p>It provides:
 * <ul>
 *   <li>{@link HashtollGuard}, from the {@code hashtoll.*} settings and the application's {@link Clock} bean if it has
 *       exactly one (the system clock otherwise);</li>
 *   <li>a {@link UsedAnswers} store, unless the application defines one: {@link InMemoryUsedAnswers} by default,
 *       {@link JdbcUsedAnswers} with {@code hashtoll.store=jdbc}; expired entries are purged every
 *       {@code hashtoll.purge-interval};</li>
 *   <li>in a Spring MVC application, the challenge endpoint ({@code GET hashtoll.challenge-path}) and the guard of
 *       {@link HashtollRequired} handlers;</li>
 *   <li>with Micrometer, the counters described in {@link HashtollMetrics}.</li>
 * </ul>
 *
 * <p>The application starts only with a valid {@code hashtoll.key}. The challenge endpoint is meant to be public:
 * if the application uses Spring Security, permit it there, and limit how often one client may call it.
 */
@AutoConfiguration
@ConditionalOnProperty(prefix = "hashtoll", name = "enabled", havingValue = "true", matchIfMissing = true)
@EnableConfigurationProperties(HashtollProperties.class)
public class HashtollAutoConfiguration {

    /** Creates the auto-configuration; Spring Boot does this. */
    public HashtollAutoConfiguration() {
    }

    /**
     * The guard, which every other part uses.
     *
     * @param properties the settings
     * @param clock      the application's clock, if it has exactly one
     * @param used       the store of used challenges
     * @param metrics    the metrics, if Micrometer is present
     * @return the guard
     * @throws IllegalStateException    if {@code hashtoll.key} is missing, or no store is available
     * @throws IllegalArgumentException if the key is too short or a setting is out of its limits
     */
    @Bean
    @ConditionalOnMissingBean
    public HashtollGuard hashtollGuard(HashtollProperties properties, ObjectProvider<Clock> clock,
            ObjectProvider<UsedAnswers> used, ObjectProvider<HashtollMetrics> metrics) {
        if (properties.key() == null || properties.key().isBlank()) {
            throw new IllegalStateException("hashtoll.key must be set to a secret of at least "
                    + SigningKey.MIN_BYTES + " bytes, or hashtoll.enabled to false");
        }
        SigningKey key = SigningKey.of(properties.key());
        SigningKey previousKey = properties.previousKey() == null || properties.previousKey().isBlank()
                ? null
                : SigningKey.of(properties.previousKey());
        UsedAnswers store = used.getIfAvailable();
        if (store == null) {
            throw new IllegalStateException("hashtoll.store=" + properties.store().name().toLowerCase(Locale.ROOT)
                    + " has no store: with jdbc, add spring-jdbc and a DataSource");
        }
        Clock theClock = clock.getIfUnique(Clock::systemUTC);
        return new HashtollGuard(
                new Challenges(key, properties.settings(), theClock),
                new Answers(key, previousKey, properties.settings(), theClock, store),
                metrics.getIfAvailable(() -> HashtollMetrics.NONE));
    }

    /**
     * Purges expired used challenges every {@code hashtoll.purge-interval}.
     *
     * @param properties the settings
     * @param used       the store
     * @param clock      the application's clock, if it has exactly one
     * @return the purger, started and stopped with the application
     */
    @Bean
    UsedAnswersPurger hashtollUsedAnswersPurger(HashtollProperties properties, UsedAnswers used,
            ObjectProvider<Clock> clock) {
        return new UsedAnswersPurger(used, clock.getIfUnique(Clock::systemUTC), properties.purgeInterval());
    }

    /** The in-memory store, the default. */
    @Configuration(proxyBeanMethods = false)
    @ConditionalOnProperty(prefix = "hashtoll", name = "store", havingValue = "memory", matchIfMissing = true)
    static class MemoryStore {

        @Bean
        @ConditionalOnMissingBean(UsedAnswers.class)
        InMemoryUsedAnswers hashtollUsedAnswers(HashtollProperties properties, ObjectProvider<Clock> clock) {
            return new InMemoryUsedAnswers(properties.memory().maxSize(), clock.getIfUnique(Clock::systemUTC));
        }
    }

    /** The JDBC store, with {@code hashtoll.store=jdbc}. */
    @Configuration(proxyBeanMethods = false)
    @ConditionalOnClass(JdbcTemplate.class)
    @ConditionalOnProperty(prefix = "hashtoll", name = "store", havingValue = "jdbc")
    static class JdbcStore {

        @Bean
        @ConditionalOnMissingBean(UsedAnswers.class)
        JdbcUsedAnswers hashtollUsedAnswers(HashtollProperties properties, ObjectProvider<DataSource> dataSource) {
            DataSource source = dataSource.getIfUnique();
            if (source == null) {
                throw new IllegalStateException("hashtoll.store=jdbc needs exactly one DataSource");
            }
            return new JdbcUsedAnswers(new JdbcTemplate(source), properties.jdbc().table());
        }
    }

    /** Counters on the application's {@code MeterRegistry}, when Micrometer is present. */
    @Configuration(proxyBeanMethods = false)
    @ConditionalOnClass(MeterRegistry.class)
    static class Metrics {

        @Bean
        @ConditionalOnMissingBean
        HashtollMetrics hashtollMetrics(ObjectProvider<MeterRegistry> registry) {
            return new MicrometerHashtollMetrics(registry);
        }
    }

    /** The challenge endpoint and the guard of {@link HashtollRequired} handlers, in a Spring MVC application. */
    @Configuration(proxyBeanMethods = false)
    @ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
    @ConditionalOnClass(WebMvcConfigurer.class)
    static class WebMvc {

        @Bean
        RouterFunction<ServerResponse> hashtollChallengeEndpoint(HashtollProperties properties,
                HashtollGuard guard) {
            return RouterFunctions.route()
                    .GET(properties.challengePath(), request -> ServerResponse.ok()
                            .contentType(MediaType.APPLICATION_JSON)
                            .cacheControl(CacheControl.noStore())
                            .body(guard.issue().toJson()))
                    .build();
        }

        @Bean
        WebMvcConfigurer hashtollWebMvcConfigurer(HashtollProperties properties, HashtollGuard guard,
                ObjectProvider<JsonAnswerReader> json) {
            HashtollInterceptor interceptor = new HashtollInterceptor(guard, properties.header(), properties.field(),
                    json.getIfAvailable(), properties.maxBodySize().toBytes());
            return new WebMvcConfigurer() {
                @Override
                public void addInterceptors(InterceptorRegistry registry) {
                    registry.addInterceptor(interceptor);
                }
            };
        }

        /** Answers in JSON bodies, when Jackson is present: the body is made readable twice for them. */
        @Configuration(proxyBeanMethods = false)
        @ConditionalOnClass(name = "tools.jackson.databind.json.JsonMapper")
        static class JsonBody {

            @Bean
            JsonAnswerReader hashtollJsonAnswerReader(HashtollProperties properties) {
                return new JsonAnswerReader(properties.field());
            }

            @Bean
            FilterRegistrationBean<RereadableBodyFilter> hashtollRereadableBodyFilter() {
                FilterRegistrationBean<RereadableBodyFilter> registration =
                        new FilterRegistrationBean<>(new RereadableBodyFilter());
                registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
                return registration;
            }
        }
    }
}
