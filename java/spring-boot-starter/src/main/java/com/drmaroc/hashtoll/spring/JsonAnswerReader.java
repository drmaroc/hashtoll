/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Reads the answer from a JSON body: the top-level string member named by {@code hashtoll.field}. Loaded only when
 * Jackson is present.
 */
final class JsonAnswerReader {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final String field;

    /**
     * @param field the top-level member that carries the answer
     */
    JsonAnswerReader(String field) {
        this.field = field;
    }

    /**
     * Finds the answer in a body.
     *
     * @param body the body's bytes
     * @return the member's value, or {@code null} when the body is empty, not a JSON object, or has no such string
     *         member
     */
    String answerIn(byte[] body) {
        if (body.length == 0) {
            return null;
        }
        try {
            JsonNode node = JSON.readTree(body);
            JsonNode answer = node == null ? null : node.get(field);
            return answer != null && answer.isString() ? answer.stringValue() : null;
        } catch (JacksonException e) {
            return null;
        }
    }
}
