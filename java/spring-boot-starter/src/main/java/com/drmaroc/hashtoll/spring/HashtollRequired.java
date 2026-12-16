/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Requires a valid hashtoll answer before a Spring MVC handler runs.
 *
 * <pre>{@code
 * @PostMapping("/sign-up")
 * @HashtollRequired
 * ResponseEntity<Void> signUp(@RequestBody SignUp form) { … }
 * }</pre>
 *
 * <p>The answer is taken from, in this order:
 * <ol>
 *   <li>the request header {@code hashtoll.header} ({@code Hashtoll} by default);</li>
 *   <li>for a form ({@code application/x-www-form-urlencoded} or {@code multipart/form-data}), the field
 *       {@code hashtoll.field} ({@code hashtoll} by default);</li>
 *   <li>otherwise, the top-level string member {@code hashtoll.field} of a JSON body (with Jackson). The body is read
 *       into memory once, before the handler, and replayed to it, so the handler receives it whole. Leave the member
 *       in the class the body binds to, or let unknown members be ignored (Spring Boot's default).</li>
 * </ol>
 *
 * <p>The answer is checked before the handler's arguments are resolved, so the handler never runs unchecked, whatever
 * its arguments. An answer that is missing or refused stops the request with {@link HashtollRefusedException},
 * whatever the reason. Each accepted answer is used up: the client fetches a new challenge for its next request. An
 * accepted request is checked once: its later dispatches (an async handler completing, a forward) are not checked
 * again.
 *
 * <p>On a class, it applies to every handler method of the class. It has no effect when {@code hashtoll.enabled} is
 * {@code false}.
 */
@Documented
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.METHOD, ElementType.TYPE})
public @interface HashtollRequired {
}
