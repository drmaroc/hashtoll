/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * A small, strict JSON reader (RFC 8259), enough for an answer and for the test cases.
 *
 * <p>Objects become {@code Map<String, Object>} (keys in order, duplicates refused), arrays {@code List<Object>},
 * strings {@code String}, numbers {@link Number} (keeping the literal as written), {@code true}/{@code false}
 * {@code Boolean} and {@code null} {@link #NULL}. Anything else, or anything nested deeper than {@value #MAX_DEPTH},
 * throws {@link IllegalArgumentException}.
 */
final class Json {

    /** JSON {@code null}, distinct from a missing member. */
    static final Object NULL = new Object() {
        @Override
        public String toString() {
            return "null";
        }
    };

    /** A JSON number, kept as its literal so a reader can tell {@code 7321} from {@code 7.321e3}. */
    record Number(String literal) {

        private static final Pattern PLAIN_INTEGER = Pattern.compile("-?(0|[1-9][0-9]*)");

        /**
         * Tells whether the literal is an integer written with digits only: no fraction, no exponent.
         *
         * @return whether it matches {@code -?(0|[1-9][0-9]*)}
         */
        boolean isPlainInteger() {
            return PLAIN_INTEGER.matcher(literal).matches();
        }
    }

    /** The deepest nesting accepted; an answer nests 3 deep, so this only stops a client from exhausting the stack. */
    static final int MAX_DEPTH = 16;

    private static final Pattern NUMBER = Pattern.compile("-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][+-]?[0-9]+)?");

    private final String text;
    private int position;

    private Json(String text) {
        this.text = text;
    }

    /**
     * Reads one JSON value, with optional whitespace around it and nothing else.
     *
     * @param text the JSON text
     * @return the value, as the class description gives the types
     * @throws IllegalArgumentException if {@code text} is not exactly one valid JSON value, has a duplicate member
     *                                  name, or nests deeper than {@value #MAX_DEPTH}
     */
    static Object parse(String text) {
        Json reader = new Json(text);
        reader.skipWhitespace();
        Object value = reader.value(0);
        reader.skipWhitespace();
        if (reader.position != text.length()) {
            throw malformed();
        }
        return value;
    }

    /** Reads any value at the current position. */
    private Object value(int depth) {
        if (depth > MAX_DEPTH || position >= text.length()) {
            throw malformed();
        }
        char c = text.charAt(position);
        return switch (c) {
            case '{' -> object(depth);
            case '[' -> array(depth);
            case '"' -> string();
            case 't' -> literal("true", Boolean.TRUE);
            case 'f' -> literal("false", Boolean.FALSE);
            case 'n' -> literal("null", NULL);
            default -> number();
        };
    }

    /** Reads an object; a member name seen twice is refused rather than silently overwritten. */
    private Map<String, Object> object(int depth) {
        position++;
        Map<String, Object> members = new LinkedHashMap<>();
        skipWhitespace();
        if (peek() == '}') {
            position++;
            return Collections.unmodifiableMap(members);
        }
        while (true) {
            skipWhitespace();
            if (peek() != '"') {
                throw malformed();
            }
            String name = string();
            skipWhitespace();
            expect(':');
            skipWhitespace();
            if (members.put(name, value(depth + 1)) != null) {
                throw malformed();
            }
            skipWhitespace();
            char c = next();
            if (c == '}') {
                return Collections.unmodifiableMap(members);
            }
            if (c != ',') {
                throw malformed();
            }
        }
    }

    /** Reads an array. */
    private List<Object> array(int depth) {
        position++;
        List<Object> items = new ArrayList<>();
        skipWhitespace();
        if (peek() == ']') {
            position++;
            return Collections.unmodifiableList(items);
        }
        while (true) {
            skipWhitespace();
            items.add(value(depth + 1));
            skipWhitespace();
            char c = next();
            if (c == ']') {
                return Collections.unmodifiableList(items);
            }
            if (c != ',') {
                throw malformed();
            }
        }
    }

    /** Reads a string, resolving escapes; raw control characters are refused, as RFC 8259 requires. */
    private String string() {
        expect('"');
        StringBuilder out = new StringBuilder();
        while (true) {
            char c = next();
            if (c == '"') {
                return out.toString();
            }
            if (c < 0x20) {
                throw malformed();
            }
            if (c != '\\') {
                out.append(c);
                continue;
            }
            char escaped = next();
            switch (escaped) {
                case '"', '\\', '/' -> out.append(escaped);
                case 'b' -> out.append('\b');
                case 'f' -> out.append('\f');
                case 'n' -> out.append('\n');
                case 'r' -> out.append('\r');
                case 't' -> out.append('\t');
                case 'u' -> {
                    if (position + 4 > text.length()) {
                        throw malformed();
                    }
                    try {
                        out.append((char) Integer.parseInt(text.substring(position, position + 4), 16));
                    } catch (NumberFormatException e) {
                        throw malformed();
                    }
                    position += 4;
                }
                default -> throw malformed();
            }
        }
    }

    /** Reads a number, keeping its literal. */
    private Number number() {
        var matcher = NUMBER.matcher(text).region(position, text.length());
        if (!matcher.lookingAt()) {
            throw malformed();
        }
        position = matcher.end();
        return new Number(matcher.group());
    }

    /** Reads {@code true}, {@code false} or {@code null}. */
    private Object literal(String word, Object value) {
        if (!text.startsWith(word, position)) {
            throw malformed();
        }
        position += word.length();
        return value;
    }

    private void skipWhitespace() {
        while (position < text.length()) {
            char c = text.charAt(position);
            if (c != ' ' && c != '\t' && c != '\n' && c != '\r') {
                return;
            }
            position++;
        }
    }

    private char peek() {
        if (position >= text.length()) {
            throw malformed();
        }
        return text.charAt(position);
    }

    private char next() {
        char c = peek();
        position++;
        return c;
    }

    private void expect(char c) {
        if (next() != c) {
            throw malformed();
        }
    }

    private static IllegalArgumentException malformed() {
        return new IllegalArgumentException("malformed JSON");
    }
}
