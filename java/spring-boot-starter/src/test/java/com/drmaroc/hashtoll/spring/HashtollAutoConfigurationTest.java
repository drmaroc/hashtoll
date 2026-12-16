/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import static org.assertj.core.api.Assertions.assertThat;

import com.drmaroc.hashtoll.InMemoryUsedAnswers;
import com.drmaroc.hashtoll.UsedAnswers;
import java.time.Instant;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.test.context.runner.WebApplicationContextRunner;
import org.springframework.jdbc.datasource.SimpleDriverDataSource;
import org.springframework.web.servlet.function.RouterFunction;

/** Which beans the auto-configuration provides, and when the application refuses to start. */
class HashtollAutoConfigurationTest {

    private static final String SECRET = "a-secret-key-that-must-never-appear-in-messages";

    private final WebApplicationContextRunner web = new WebApplicationContextRunner()
            .withConfiguration(AutoConfigurations.of(HashtollAutoConfiguration.class));

    private final ApplicationContextRunner plain = new ApplicationContextRunner()
            .withConfiguration(AutoConfigurations.of(HashtollAutoConfiguration.class));

    @Test
    void providesTheGuardTheMemoryStoreAndTheWebPartsWithAKey() {
        web.withPropertyValues("hashtoll.key=" + SECRET).run(context -> {
            assertThat(context).hasNotFailed();
            assertThat(context).hasSingleBean(HashtollGuard.class);
            assertThat(context).hasSingleBean(InMemoryUsedAnswers.class);
            assertThat(context).hasSingleBean(UsedAnswersPurger.class);
            assertThat(context).hasSingleBean(JsonAnswerReader.class);
            assertThat(context).hasBean("hashtollRereadableBodyFilter");
            assertThat(context).hasBean("hashtollChallengeEndpoint");
            assertThat(context.getBean("hashtollChallengeEndpoint")).isInstanceOf(RouterFunction.class);
        });
    }

    @Test
    void leavesOutTheWebPartsOutsideAWebApplication() {
        plain.withPropertyValues("hashtoll.key=" + SECRET).run(context -> {
            assertThat(context).hasSingleBean(HashtollGuard.class);
            assertThat(context).doesNotHaveBean("hashtollChallengeEndpoint");
            assertThat(context).doesNotHaveBean(JsonAnswerReader.class);
        });
    }

    @Test
    void providesNothingWhenDisabled() {
        web.withPropertyValues("hashtoll.enabled=false").run(context -> {
            assertThat(context).hasNotFailed();
            assertThat(context).doesNotHaveBean(HashtollGuard.class);
            assertThat(context).doesNotHaveBean(UsedAnswers.class);
            assertThat(context).doesNotHaveBean("hashtollChallengeEndpoint");
        });
    }

    @Test
    void refusesToStartWithoutAKey() {
        web.run(context -> assertThat(context).getFailure()
                .rootCause().hasMessageContaining("hashtoll.key must be set"));
    }

    @Test
    void refusesToStartWithAShortKeyWithoutRevealingIt() {
        web.withPropertyValues("hashtoll.key=short-secret-value").run(context -> assertThat(context).getFailure()
                .rootCause().hasMessageContaining("at least 32 bytes").hasMessageNotContaining("short-secret-value"));
        web.withPropertyValues("hashtoll.key=" + SECRET, "hashtoll.previous-key=old-short-secret").run(context ->
                assertThat(context).getFailure().rootCause().hasMessageNotContaining("old-short-secret"));
    }

    @Test
    void refusesToStartWithSettingsOutOfLimits() {
        web.withPropertyValues("hashtoll.key=" + SECRET, "hashtoll.cost=0").run(context ->
                assertThat(context).getFailure().rootCause().hasMessageContaining("cost"));
    }

    @Test
    void refusesToStartWithABodyLimitOutOfLimits() {
        web.withPropertyValues("hashtoll.key=" + SECRET, "hashtoll.max-body-size=0").run(context ->
                assertThat(context).getFailure().rootCause().hasMessageContaining("hashtoll.max-body-size"));
        web.withPropertyValues("hashtoll.key=" + SECRET, "hashtoll.max-body-size=2GB").run(context ->
                assertThat(context).getFailure().rootCause().hasMessageContaining("hashtoll.max-body-size"));
    }

    @Test
    void neverShowsTheKeysInTheProperties() {
        web.withPropertyValues("hashtoll.key=" + SECRET, "hashtoll.previous-key=" + SECRET + "-old").run(context ->
                assertThat(context.getBean(HashtollProperties.class).toString())
                        .doesNotContain(SECRET).contains("key=[redacted]"));
    }

    @Test
    void usesTheApplicationsOwnStore() {
        UsedAnswers own = new UsedAnswers() {
            @Override
            public boolean markUsed(String signature, Instant expiresAt) {
                return false;
            }

            @Override
            public void purgeExpired(Instant now) {
            }
        };
        web.withPropertyValues("hashtoll.key=" + SECRET)
                .withBean(UsedAnswers.class, () -> own)
                .run(context -> {
                    assertThat(context).hasSingleBean(UsedAnswers.class);
                    assertThat(context.getBean(UsedAnswers.class)).isSameAs(own);
                });
    }

    @Test
    void usesTheJdbcStoreWhenAsked() {
        web.withPropertyValues("hashtoll.key=" + SECRET, "hashtoll.store=jdbc")
                .withBean(DataSource.class, SimpleDriverDataSource::new)
                .run(context -> assertThat(context).hasSingleBean(JdbcUsedAnswers.class));
    }

    @Test
    void refusesToStartWithTheJdbcStoreButNoDataSource() {
        web.withPropertyValues("hashtoll.key=" + SECRET, "hashtoll.store=jdbc").run(context ->
                assertThat(context).getFailure().rootCause().hasMessageContaining("DataSource"));
    }

    @Test
    void refusesATableNameThatIsNotAPlainName() {
        web.withPropertyValues("hashtoll.key=" + SECRET, "hashtoll.store=jdbc",
                        "hashtoll.jdbc.table=t; drop table x")
                .withBean(DataSource.class, SimpleDriverDataSource::new)
                .run(context -> assertThat(context).getFailure().rootCause()
                        .hasMessageContaining("plain table name"));
    }
}
