/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Arrays;
import java.util.Locale;
import org.springframework.core.MethodParameter;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.http.HttpEntity;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * Enforces {@link HashtollRequired} before the handler runs, from the header or a form field.
 *
 * <p>When neither carries an answer and the handler reads a body, the check is left to
 * {@link HashtollRequestBodyAdvice}, which reads the answer from the JSON body as it is bound: the request is marked
 * {@link #PENDING}, and the advice refuses it if the body is empty or has no answer. Without the advice (no Jackson),
 * such a request is refused here. Either way, a handler marked {@link HashtollRequired} never runs unchecked.
 */
final class HashtollInterceptor implements HandlerInterceptor {

    /** Request attribute: the answer is to be read from the body, by {@link HashtollRequestBodyAdvice}. */
    static final String PENDING = HashtollInterceptor.class.getName() + ".PENDING";

    private final HashtollGuard guard;
    private final String header;
    private final String field;
    private final boolean bodySupported;

    /**
     * @param guard         checks the answers
     * @param header        the header that may carry the answer
     * @param field         the form field that may carry the answer
     * @param bodySupported whether {@link HashtollRequestBodyAdvice} is registered to read answers from JSON bodies
     */
    HashtollInterceptor(HashtollGuard guard, String header, String field, boolean bodySupported) {
        this.guard = guard;
        this.header = header;
        this.field = field;
        this.bodySupported = bodySupported;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (!(handler instanceof HandlerMethod method) || !isRequired(method)) {
            return true;
        }
        String answer = request.getHeader(header);
        if (answer == null && isForm(request)) {
            answer = request.getParameter(field);
        }
        if (answer == null && bodySupported && readsBody(method)) {
            request.setAttribute(PENDING, Boolean.TRUE);
            return true;
        }
        guard.require(answer);
        return true;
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

    private static boolean readsBody(HandlerMethod method) {
        return Arrays.stream(method.getMethodParameters()).anyMatch(HashtollInterceptor::isBody);
    }

    private static boolean isBody(MethodParameter parameter) {
        return parameter.hasParameterAnnotation(RequestBody.class)
                || HttpEntity.class.isAssignableFrom(parameter.getParameterType());
    }
}
