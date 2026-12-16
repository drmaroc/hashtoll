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
import org.springframework.http.InvalidMediaTypeException;
import org.springframework.http.MediaType;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.util.WebUtils;

/**
 * Enforces {@link HashtollRequired}: decides every guarded request here, before the handler and its arguments, so a
 * guarded handler never runs unchecked, whatever its arguments are.
 *
 * <p>The answer is the header; else, for a form, the form field; else, for a JSON body, its member, read through
 * {@link RereadableBodyFilter} so the handler still receives the whole body. No answer is a refusal. A JSON body is
 * read only up to {@code hashtoll.max-body-size}: a larger one is refused, without being read when it declares its
 * length, so a client cannot make the server hold a body it never had to answer for.
 *
 * <p>A request is checked once: it is marked {@link #CHECKED} when accepted, and later dispatches of the same request
 * (async completion, forwards) are let through, since its answer is already used up.
 */
final class HashtollInterceptor implements HandlerInterceptor {

    /** Request attribute: this request's answer was accepted. */
    static final String CHECKED = HashtollInterceptor.class.getName() + ".CHECKED";

    /** The largest {@code hashtoll.max-body-size} accepted, 1 GB: a body is read into one array. */
    private static final long MAX_BODY_SIZE_LIMIT = 1L << 30;

    private final HashtollGuard guard;
    private final String header;
    private final String field;
    private final JsonAnswerReader json;
    private final int maxBodySize;

    /**
     * @param guard  checks the answers
     * @param header the header that may carry the answer
     * @param field  the form field that may carry the answer
     * @param json   reads the answer from a JSON body, or {@code null} without Jackson: answers then come from the
     *               header or a form only
     * @param maxBodySize the largest JSON body read, in bytes
     * @throws IllegalArgumentException if {@code maxBodySize} is not between 1 byte and 1 GB
     */
    HashtollInterceptor(HashtollGuard guard, String header, String field, JsonAnswerReader json, long maxBodySize) {
        if (maxBodySize < 1 || maxBodySize > MAX_BODY_SIZE_LIMIT) {
            throw new IllegalArgumentException("hashtoll.max-body-size must be between 1B and 1GB");
        }
        this.guard = guard;
        this.header = header;
        this.field = field;
        this.json = json;
        this.maxBodySize = (int) maxBodySize;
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
        if (json == null || !isJson(request)) {
            return null;
        }
        RereadableBodyFilter.RereadableBodyRequest body =
                WebUtils.getNativeRequest(request, RereadableBodyFilter.RereadableBodyRequest.class);
        byte[] bytes = body == null ? null : body.body(maxBodySize);
        return bytes == null ? null : json.answerIn(bytes);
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

    /** Whether the request declares a JSON body: {@code application/json} or {@code application/*+json}. */
    private static boolean isJson(HttpServletRequest request) {
        String contentType = request.getContentType();
        if (contentType == null) {
            return false;
        }
        try {
            MediaType type = MediaType.parseMediaType(contentType);
            return "application".equals(type.getType())
                    && ("json".equals(type.getSubtype()) || "json".equals(type.getSubtypeSuffix()));
        } catch (InvalidMediaTypeException e) {
            return false;
        }
    }
}
