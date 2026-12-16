/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.DelegatingServletInputStream;
import org.springframework.mock.web.MockHttpServletRequest;

/** Reading a body up to a limit, with and without a declared length. */
class RereadableBodyFilterTest {

    @Test
    void readsABodyWithinTheLimitAndReplaysIt() throws IOException {
        var request = new RereadableBodyFilter.RereadableBodyRequest(streamed("{\"a\":1}", false));

        assertThat(request.body(7)).asString(StandardCharsets.UTF_8).isEqualTo("{\"a\":1}");
        assertThat(request.getInputStream().readAllBytes()).asString(StandardCharsets.UTF_8).isEqualTo("{\"a\":1}");
        assertThat(request.getReader().readLine()).isEqualTo("{\"a\":1}");
    }

    @Test
    void neverReadsABodyThatDeclaresALargerLength() throws IOException {
        Counted source = new Counted("{\"a\":12}");
        var request = new RereadableBodyFilter.RereadableBodyRequest(withStream(source, true));

        assertThat(request.body(7)).isNull();
        assertThat(source.read).isZero();
    }

    @Test
    void stopsReadingAnUndeclaredBodyJustPastTheLimit() throws IOException {
        Counted source = new Counted("x".repeat(10_000));
        var request = new RereadableBodyFilter.RereadableBodyRequest(withStream(source, false));

        assertThat(request.body(100)).isNull();
        assertThat(source.read).isEqualTo(101);
        assertThat(request.body(100)).as("still refused, nothing more read").isNull();
        assertThat(source.read).isEqualTo(101);
    }

    private static MockHttpServletRequest streamed(String body, boolean declareLength) {
        return withStream(new Counted(body), declareLength);
    }

    /** A request over {@code source}, with its length declared or, as for a chunked body, not. */
    private static MockHttpServletRequest withStream(Counted source, boolean declareLength) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/") {
            @Override
            public DelegatingServletInputStream getInputStream() {
                return new DelegatingServletInputStream(source);
            }

            @Override
            public long getContentLengthLong() {
                return declareLength ? source.length : -1;
            }
        };
        request.setContentType("application/json");
        return request;
    }

    /** A body that counts the bytes read from it. */
    private static final class Counted extends InputStream {

        private final ByteArrayInputStream bytes;
        private final int length;
        private int read;

        Counted(String body) {
            byte[] content = body.getBytes(StandardCharsets.UTF_8);
            this.bytes = new ByteArrayInputStream(content);
            this.length = content.length;
        }

        @Override
        public int read() {
            int b = bytes.read();
            if (b >= 0) {
                read++;
            }
            return b;
        }

        @Override
        public int read(byte[] buffer, int offset, int count) {
            int n = bytes.read(buffer, offset, count);
            if (n > 0) {
                read += n;
            }
            return n;
        }
    }
}
