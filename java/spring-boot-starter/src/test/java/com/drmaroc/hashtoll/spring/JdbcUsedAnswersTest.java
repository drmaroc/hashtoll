/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import static org.assertj.core.api.Assertions.assertThat;

import com.drmaroc.hashtoll.UsedAnswers;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import javax.sql.DataSource;
import liquibase.integration.spring.SpringLiquibase;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * The JDBC store against PostgreSQL, with its table made both ways the starter ships: the SQL file, and the Liquibase
 * changelog in a schema of its own.
 */
@Testcontainers
class JdbcUsedAnswersTest {

    /** Docker's official image, from its mirror on Amazon ECR Public: anonymous pulls from Docker Hub fail in CI. */
    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(
            DockerImageName.parse("public.ecr.aws/docker/library/postgres:18-alpine")
                    .asCompatibleSubstituteFor("postgres"));

    static JdbcTemplate jdbc;
    static TransactionTemplate transaction;

    @BeforeAll
    static void createTables() throws Exception {
        DataSource dataSource = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(),
                POSTGRES.getPassword());
        jdbc = new JdbcTemplate(dataSource);
        transaction = new TransactionTemplate(new DataSourceTransactionManager(dataSource));

        new ResourceDatabasePopulator(new ClassPathResource(JdbcUsedAnswers.SCHEMA)).execute(dataSource);

        jdbc.execute("create schema migrated");
        SpringLiquibase liquibase = new SpringLiquibase();
        liquibase.setDataSource(dataSource);
        liquibase.setChangeLog("classpath:" + JdbcUsedAnswers.LIQUIBASE_CHANGELOG);
        liquibase.setDefaultSchema("migrated");
        liquibase.afterPropertiesSet();
    }

    @Test
    void marksEachChallengeOnce() {
        JdbcUsedAnswers used = new JdbcUsedAnswers(jdbc, "hashtoll_used_answer");
        String signature = signature('a');

        assertThat(used.markUsed(signature, Instant.ofEpochSecond(2_000_000_000L))).isTrue();
        assertThat(used.markUsed(signature, Instant.ofEpochSecond(2_000_000_000L))).isFalse();
        assertThat(used.markUsed(signature('b'), Instant.ofEpochSecond(2_000_000_000L))).isTrue();
    }

    @Test
    void worksWithTheTableTheLiquibaseChangelogCreates() {
        JdbcUsedAnswers used = new JdbcUsedAnswers(jdbc, "migrated.hashtoll_used_answer");

        assertThat(used.markUsed(signature('c'), Instant.ofEpochSecond(2_000_000_000L))).isTrue();
        assertThat(used.markUsed(signature('c'), Instant.ofEpochSecond(2_000_000_000L))).isFalse();
    }

    @Test
    void acceptsConcurrentMarksOfOneChallengeOnce() throws Exception {
        JdbcUsedAnswers used = new JdbcUsedAnswers(jdbc, "hashtoll_used_answer");
        String signature = signature('d');
        int threads = 16;
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Boolean>> results = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(threads)) {
            for (int i = 0; i < threads; i++) {
                Callable<Boolean> task = () -> {
                    start.await();
                    return used.markUsed(signature, Instant.ofEpochSecond(2_000_000_000L));
                };
                results.add(pool.submit(task));
            }
            start.countDown();
            int marked = 0;
            for (Future<Boolean> result : results) {
                if (result.get()) {
                    marked++;
                }
            }
            assertThat(marked).isEqualTo(1);
        }
    }

    @Test
    void keepsTheSurroundingTransactionUsableAfterAReuse() {
        JdbcUsedAnswers used = new JdbcUsedAnswers(jdbc, "hashtoll_used_answer");
        String signature = signature('g');

        transaction.executeWithoutResult(status -> {
            assertThat(used.markUsed(signature, Instant.ofEpochSecond(2_000_000_000L))).isTrue();
            assertThat(used.markUsed(signature, Instant.ofEpochSecond(2_000_000_000L))).isFalse();
            // On PostgreSQL a failed statement aborts the transaction: this would fail without the savepoint.
            assertThat(count(signature)).isOne();
            assertThat(used.markUsed(signature('h'), Instant.ofEpochSecond(2_000_000_000L))).isTrue();
        });

        assertThat(count(signature)).isOne();
        assertThat(count(signature('h'))).isOne();
    }

    @Test
    void leavesARolledBackTransactionsMarksOut() {
        JdbcUsedAnswers used = new JdbcUsedAnswers(jdbc, "hashtoll_used_answer");

        transaction.executeWithoutResult(status -> {
            assertThat(used.markUsed(signature('i'), Instant.ofEpochSecond(2_000_000_000L))).isTrue();
            status.setRollbackOnly();
        });

        assertThat(count(signature('i'))).isZero();
        assertThat(used.markUsed(signature('i'), Instant.ofEpochSecond(2_000_000_000L))).isTrue();
    }

    @Test
    void purgesRowsOnlyAGraceAfterTheyExpire() {
        JdbcUsedAnswers used = new JdbcUsedAnswers(jdbc, "hashtoll_used_answer");
        used.markUsed(signature('e'), Instant.ofEpochSecond(1_000));
        used.markUsed(signature('f'), Instant.ofEpochSecond(3_000));

        // An answer to "e" is still accepted at 1 000.9 s: its row must survive a purge then, and for the grace.
        used.purgeExpired(Instant.ofEpochSecond(1_000, 900_000_000));
        used.purgeExpired(Instant.ofEpochSecond(1_000).plus(UsedAnswers.PURGE_GRACE));
        assertThat(count(signature('e'))).isOne();

        used.purgeExpired(Instant.ofEpochSecond(1_001).plus(UsedAnswers.PURGE_GRACE));
        assertThat(count(signature('e'))).isZero();
        assertThat(count(signature('f'))).isOne();
        assertThat(used.markUsed(signature('f'), Instant.ofEpochSecond(3_000))).isFalse();
    }

    private static int count(String signature) {
        Integer n = jdbc.queryForObject("select count(*) from hashtoll_used_answer where signature = ?",
                Integer.class, signature);
        return n == null ? 0 : n;
    }

    /** A signature-shaped value: 64 hex characters. */
    private static String signature(char c) {
        return String.valueOf(c).repeat(64);
    }
}
