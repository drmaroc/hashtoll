/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Makes request bodies readable twice, so {@link HashtollInterceptor} can read the answer from a JSON body before the
 * handler runs, and the handler still receives the whole body.
 *
 * <p>The wrapper costs nothing until the interceptor asks for the body: only then is it read into memory, once and up
 * to a limit, and later reads replay it. Requests the interceptor does not read pass through untouched.
 */
final class RereadableBodyFilter extends OncePerRequestFilter {

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        chain.doFilter(new RereadableBodyRequest(request), response);
    }

    /** A request whose body can be read by {@link #body(int)} and then again by anyone. */
    static final class RereadableBodyRequest extends HttpServletRequestWrapper {

        private byte[] body;
        private boolean tooLarge;

        RereadableBodyRequest(HttpServletRequest request) {
            super(request);
        }

        /**
         * Reads the whole body, once, if it is at most {@code limit} bytes; later reads of the request replay it. A body
         * that declares a larger length is not read at all; one that turns out larger is read only past the limit.
         *
         * @param limit the most bytes read into memory
         * @return the body's bytes, empty when there is none, or {@code null} when it is larger than {@code limit}
         * @throws IOException if the body cannot be read
         */
        synchronized byte[] body(int limit) throws IOException {
            if (body == null && !tooLarge) {
                if (getContentLengthLong() > limit) {
                    tooLarge = true;
                    return null;
                }
                byte[] read = super.getInputStream().readNBytes(limit + 1);
                if (read.length > limit) {
                    tooLarge = true;
                    return null;
                }
                body = read;
            }
            return body;
        }

        @Override
        public synchronized ServletInputStream getInputStream() throws IOException {
            return body == null ? super.getInputStream() : new Replay(body);
        }

        @Override
        public synchronized BufferedReader getReader() throws IOException {
            if (body == null) {
                return super.getReader();
            }
            String encoding = getCharacterEncoding();
            Charset charset = encoding == null ? StandardCharsets.UTF_8 : Charset.forName(encoding);
            return new BufferedReader(new InputStreamReader(new ByteArrayInputStream(body), charset));
        }
    }

    /** A body already read, served again. */
    private static final class Replay extends ServletInputStream {

        private final ByteArrayInputStream bytes;

        Replay(byte[] body) {
            this.bytes = new ByteArrayInputStream(body);
        }

        @Override
        public int read() {
            return bytes.read();
        }

        @Override
        public int read(byte[] buffer, int offset, int length) {
            return bytes.read(buffer, offset, length);
        }

        @Override
        public boolean isFinished() {
            return bytes.available() == 0;
        }

        @Override
        public boolean isReady() {
            return true;
        }

        @Override
        public void setReadListener(ReadListener listener) {
            throw new UnsupportedOperationException("a replayed body is read synchronously");
        }
    }
}
