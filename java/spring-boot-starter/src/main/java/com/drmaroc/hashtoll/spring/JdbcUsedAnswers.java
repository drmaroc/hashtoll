/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import com.drmaroc.hashtoll.UsedAnswers;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Savepoint;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Objects;
import java.util.regex.Pattern;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Used challenges in a database table, shared by every instance of the application ({@code hashtoll.store=jdbc}).
 *
 * <p><b>The table.</b> Create it with the application's migrations, from one of the two files the starter ships:
 * <ul>
 *   <li>Liquibase: include {@value #LIQUIBASE_CHANGELOG} from the application's changelog;</li>
 *   <li>plain SQL: {@value #SCHEMA}.</li>
 * </ul>
 * Both create the table {@code hashtoll_used_answer}: the challenge's signature ({@code char(64)}, primary key) and
 * when it expires ({@code timestamp with time zone}, indexed). It holds no personal data. With another table name,
 * set {@code hashtoll.jdbc.table} and adapt the file.
 *
 * <p><b>How it works.</b> {@link #markUsed} inserts a row; the primary key makes it atomic across instances, and a
 * duplicate means the challenge was used. {@link #purgeExpired} deletes rows that expired more than
 * {@link #PURGE_GRACE} ago; the starter calls it every {@code hashtoll.purge-interval}.
 *
 * <p><b>Transactions.</b> When the application's transaction is active on the same {@code DataSource}, as in a
 * {@code @Transactional} test, the row is inserted in it, under a savepoint: a reused challenge's duplicate key is
 * rolled back to the savepoint and does not abort the transaction, even on databases that abort a transaction on any
 * error, PostgreSQL among them. A mark made in a transaction that is rolled back is undone with it, and the answer
 * can be used again: in production, check answers outside the application's transactions, as
 * {@link HashtollRequired} does by checking before the handler runs.
 *
 * <p>Thread-safe.
 */
public final class JdbcUsedAnswers implements UsedAnswers {

    /** The Liquibase changelog that creates the default table, on the classpath. */
    public static final String LIQUIBASE_CHANGELOG = "com/drmaroc/hashtoll/spring/jdbc/hashtoll-changelog.yaml";

    /** The SQL that creates the default table, on the classpath. */
    public static final String SCHEMA = "com/drmaroc/hashtoll/spring/jdbc/schema.sql";

    private static final Pattern TABLE_NAME = Pattern.compile("[A-Za-z_][A-Za-z0-9_]*(\\.[A-Za-z_][A-Za-z0-9_]*)?");

    private final JdbcTemplate jdbc;
    private final String insert;
    private final String delete;

    /**
     * Creates the store.
     *
     * @param jdbc  the template on the application's database
     * @param table the table's name, letters, digits and underscores, optionally qualified by a schema
     * @throws IllegalArgumentException if {@code table} is not such a name; it is never quoted or escaped, so it is
     *                                  refused rather than risking SQL from configuration
     */
    public JdbcUsedAnswers(JdbcTemplate jdbc, String table) {
        this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
        if (table == null || !TABLE_NAME.matcher(table).matches()) {
            throw new IllegalArgumentException("hashtoll.jdbc.table must be a plain table name, optionally "
                    + "qualified by a schema");
        }
        this.insert = "insert into " + table + " (signature, expires_at) values (?, ?)";
        this.delete = "delete from " + table + " where expires_at < ?";
    }

    @Override
    public boolean markUsed(String signature, Instant expiresAt) {
        Objects.requireNonNull(signature, "signature");
        Objects.requireNonNull(expiresAt, "expiresAt");
        Boolean marked = jdbc.execute((ConnectionCallback<Boolean>) connection -> insert(connection, signature,
                OffsetDateTime.ofInstant(expiresAt, ZoneOffset.UTC)));
        return Boolean.TRUE.equals(marked);
    }

    /**
     * Inserts the row on the connection the template gives: the transaction's when one is active. In a transaction
     * the insert runs under a savepoint, rolled back on failure, so a duplicate does not abort the transaction.
     */
    private boolean insert(Connection connection, String signature, OffsetDateTime expiresAt) throws SQLException {
        Savepoint savepoint = connection.getAutoCommit() ? null : connection.setSavepoint();
        try (PreparedStatement statement = connection.prepareStatement(insert)) {
            statement.setString(1, signature);
            statement.setObject(2, expiresAt);
            statement.executeUpdate();
        } catch (SQLException e) {
            if (savepoint != null) {
                try {
                    connection.rollback(savepoint);
                } catch (SQLException rollback) {
                    e.addSuppressed(rollback);
                    throw e;
                }
            }
            if (jdbc.getExceptionTranslator().translate("markUsed", insert, e) instanceof DuplicateKeyException) {
                return false;
            }
            throw e;
        }
        if (savepoint != null) {
            try {
                connection.releaseSavepoint(savepoint);
            } catch (SQLException e) {
                // Some drivers cannot release a savepoint; it then ends with the transaction, as Spring's own do.
            }
        }
        return true;
    }

    @Override
    public void purgeExpired(Instant now) {
        jdbc.update(delete, OffsetDateTime.ofInstant(now.minus(PURGE_GRACE), ZoneOffset.UTC));
    }
}
