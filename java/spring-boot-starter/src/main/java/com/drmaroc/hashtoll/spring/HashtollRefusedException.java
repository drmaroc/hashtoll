/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import java.io.Serial;
import java.net.URI;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.ErrorResponseException;

/**
 * A request's hashtoll answer was missing or refused.
 *
 * <p>The same exception, with the same content, for every reason: it never says which check failed, so a client
 * learns nothing it could use to adjust. Spring MVC renders it as {@code 400 Bad Request}, with this problem detail
 * when problem details are on ({@code spring.mvc.problemdetails.enabled=true}, or an exception handler extending
 * {@code ResponseEntityExceptionHandler}):
 *
 * <pre>{@code
 * {"type":"about:blank","title":"Bad Request","status":400,
 *  "detail":"The request could not be verified. Reload the page and try again.","code":"HASHTOLL_FAILED"}
 * }</pre>
 *
 * <p>An application with its own error format handles this exception and answers with {@link #CODE}, or its own
 * text: keep it the same for every refusal, and do not log the request's content with it.
 */
public class HashtollRefusedException extends ErrorResponseException {

    @Serial
    private static final long serialVersionUID = 1L;

    /** The error code the default response carries in its {@code code} property. */
    public static final String CODE = "HASHTOLL_FAILED";

    /** The default response's text. */
    public static final String DETAIL = "The request could not be verified. Reload the page and try again.";

    /** Creates the refusal, with its default {@code 400} problem detail. */
    public HashtollRefusedException() {
        super(HttpStatus.BAD_REQUEST, problem(), null);
    }

    private static ProblemDetail problem() {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, DETAIL);
        problem.setType(URI.create("about:blank"));
        problem.setProperty("code", CODE);
        return problem;
    }
}
