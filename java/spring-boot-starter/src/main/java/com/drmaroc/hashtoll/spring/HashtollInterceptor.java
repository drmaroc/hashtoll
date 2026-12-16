/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Locale;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.util.WebUtils;

/**
 * Enforces {@link HashtollRequired}: decides every guarded request here, before the handler and its arguments, so a
 * guarded handler never runs unchecked, whatever its arguments are.
 *
 * <p>The answer is the header; else, for a form, the form field; else the member of a JSON body, read through
 * {@link RereadableBodyFilter} so the handler still receives the whole body. No answer is a refusal.
 *
 * <p>A request is checked once: it is marked {@link #CHECKED} when accepted, and later dispatches of the same request
 * (async completion, forwards) are let through, since its answer is already used up.
 */
final class HashtollInterceptor implements HandlerInterceptor {

    /** Request attribute: this request's answer was accepted. */
    static final String CHECKED = HashtollInterceptor.class.getName() + ".CHECKED";

    private final HashtollGuard guard;
    private final String header;
    private final String field;
    private final JsonAnswerReader json;

    /**
     * @param guard  checks the answers
     * @param header the header that may carry the answer
     * @param field  the form field that may carry the answer
     * @param json   reads the answer from a JSON body, or {@code null} without Jackson: answers then come from the
     *               header or a form only
     */
    HashtollInterceptor(HashtollGuard guard, String header, String field, JsonAnswerReader json) {
        this.guard = guard;
        this.header = header;
        this.field = field;
        this.json = json;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler)
            throws IOException {
        if (!(handler instanceof HandlerMethod method) || !isRequired(method)
                || request.getAttribute(CHECKED) != null) {
            return true;
        }
        guard.require(answerOf(request));
        request.setAttribute(CHECKED, Boolean.TRUE);
        return true;
    }

    /** The answer the request carries, or {@code null}. */
    private String answerOf(HttpServletRequest request) throws IOException {
        String answer = request.getHeader(header);
        if (answer != null) {
            return answer;
        }
        if (isForm(request)) {
            return request.getParameter(field);
        }
        RereadableBodyFilter.RereadableBodyRequest body =
                WebUtils.getNativeRequest(request, RereadableBodyFilter.RereadableBodyRequest.class);
        return json == null || body == null ? null : json.answerIn(body.body());
    }

    /**
     * Tells whether a handler requires an answer: {@link HashtollRequired} on the method or its class.
     *
     * @param method the handler
     * @return whether an answer is required
     */
    static boolean isRequired(HandlerMethod method) {
        return method.hasMethodAnnotation(HashtollRequired.class)
                || AnnotatedElementUtils.hasAnnotation(method.getBeanType(), HashtollRequired.class);
    }

    private static boolean isForm(HttpServletRequest request) {
        String contentType = request.getContentType();
        if (contentType == null) {
            return false;
        }
        String type = contentType.toLowerCase(Locale.ROOT);
        return type.startsWith("application/x-www-form-urlencoded") || type.startsWith("multipart/form-data");
    }
}
