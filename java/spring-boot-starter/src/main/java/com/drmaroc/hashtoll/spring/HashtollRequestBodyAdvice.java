/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.Type;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpInputMessage;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.servlet.mvc.method.annotation.RequestBodyAdviceAdapter;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Reads the answer from a JSON request body for {@link HashtollRequired} handlers, when the header and form field
 * carried none.
 *
 * <p>Runs as the body is bound to the handler's argument, before the handler: it reads the body's bytes once, checks
 * the top-level string member named by {@code hashtoll.field}, and hands the same bytes on to the message converter.
 * A body that is empty, not JSON, or without the member is refused like any missing answer.
 *
 * <p>Acts only on requests {@link HashtollInterceptor} marked {@link HashtollInterceptor#PENDING}, so an answer is
 * never checked twice and the advice does nothing for other handlers.
 */
@ControllerAdvice
final class HashtollRequestBodyAdvice extends RequestBodyAdviceAdapter {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final HashtollGuard guard;
    private final String field;

    /**
     * @param guard checks the answers
     * @param field the top-level JSON member that carries the answer
     */
    HashtollRequestBodyAdvice(HashtollGuard guard, String field) {
        this.guard = guard;
        this.field = field;
    }

    @Override
    public boolean supports(MethodParameter parameter, Type targetType,
            Class<? extends HttpMessageConverter<?>> converterType) {
        return true; // cheap: the work happens only for requests marked PENDING
    }

    @Override
    public HttpInputMessage beforeBodyRead(HttpInputMessage message, MethodParameter parameter, Type targetType,
            Class<? extends HttpMessageConverter<?>> converterType) throws IOException {
        if (!takePending()) {
            return message;
        }
        byte[] body = message.getBody().readAllBytes();
        guard.require(answerIn(body));
        return new HttpInputMessage() {
            @Override
            public InputStream getBody() {
                return new ByteArrayInputStream(body);
            }

            @Override
            public HttpHeaders getHeaders() {
                return message.getHeaders();
            }
        };
    }

    @Override
    public Object handleEmptyBody(Object body, HttpInputMessage message, MethodParameter parameter, Type targetType,
            Class<? extends HttpMessageConverter<?>> converterType) {
        if (takePending()) {
            guard.require(null); // an empty body carries no answer
        }
        return body;
    }

    /** Clears the current request's mark and tells whether it was set. */
    private static boolean takePending() {
        RequestAttributes request = RequestContextHolder.getRequestAttributes();
        if (request == null
                || request.getAttribute(HashtollInterceptor.PENDING, RequestAttributes.SCOPE_REQUEST) == null) {
            return false;
        }
        request.removeAttribute(HashtollInterceptor.PENDING, RequestAttributes.SCOPE_REQUEST);
        return true;
    }

    /** The answer member of a JSON object, or {@code null} when the body is not such an object. */
    private String answerIn(byte[] body) {
        try {
            JsonNode node = JSON.readTree(body);
            JsonNode answer = node == null ? null : node.get(field);
            return answer != null && answer.isString() ? answer.stringValue() : null;
        } catch (JacksonException e) {
            return null;
        }
    }
}
