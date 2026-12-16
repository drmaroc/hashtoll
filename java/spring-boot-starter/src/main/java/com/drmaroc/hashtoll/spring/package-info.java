/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * hashtoll for Spring Boot: binds the settings, serves challenges, guards the endpoints that require an answer and
 * remembers used challenges until they expire.
 *
 * <h2>Using it</h2>
 *
 * <ol>
 *   <li>Add {@code com.drmaroc.hashtoll:hashtoll-spring-boot-starter} and set the key, from the environment or a
 *       secret store:
 *       <pre>hashtoll.key=${HASHTOLL_KEY}</pre>
 *       The application does not start without it, or with one shorter than 32 bytes.</li>
 *   <li>Mark the handlers that need an answer with {@link com.drmaroc.hashtoll.spring.HashtollRequired}:
 *       <pre>{@code
 * @PostMapping("/sign-up")
 * @HashtollRequired
 * ResponseEntity<Void> signUp(@RequestBody SignUp form) { … }
 * }</pre></li>
 *   <li>Let the browser fetch {@code GET /hashtoll/challenge} (permit it in Spring Security; it is public) and send
 *       the answer in the {@code Hashtoll} header, or as the {@code hashtoll} field of the form or JSON body.</li>
 *   <li>With several instances, keep used challenges in the database: {@code hashtoll.store=jdbc}, and create the
 *       table from {@link com.drmaroc.hashtoll.spring.JdbcUsedAnswers#LIQUIBASE_CHANGELOG} or
 *       {@link com.drmaroc.hashtoll.spring.JdbcUsedAnswers#SCHEMA}.</li>
 * </ol>
 *
 * <p>Every setting is described in {@link com.drmaroc.hashtoll.spring.HashtollProperties}, and what the starter
 * provides in {@link com.drmaroc.hashtoll.spring.HashtollAutoConfiguration}.
 *
 * <h2>Refusals</h2>
 *
 * <p>A missing or refused answer stops the request with
 * {@link com.drmaroc.hashtoll.spring.HashtollRefusedException}: {@code 400}, code {@code HASHTOLL_FAILED}, the same
 * for every reason. Which check refused is counted in metrics only ({@code hashtoll.answers.checked}, tagged
 * {@code outcome}); the starter writes no log line about a request, and never an answer, an address or form content.
 *
 * <h2>Behind a proxy</h2>
 *
 * <p>The starter does not look at addresses. To limit how often one client may fetch challenges or submit forms,
 * rate-limit by address in front of the application or in it, and trust forwarded addresses only from your own
 * proxy.
 */
package com.drmaroc.hashtoll.spring;
