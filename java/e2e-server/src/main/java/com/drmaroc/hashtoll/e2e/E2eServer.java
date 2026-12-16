/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.e2e;

import com.drmaroc.hashtoll.spring.HashtollRequired;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The server of the browser tests: the starter's challenge endpoint, one guarded form, and the test pages served from
 * the directory given by {@code spring.web.resources.static-locations}.
 */
@SpringBootApplication
@RestController
public class E2eServer {

    /**
     * Starts the server.
     *
     * @param args Spring Boot arguments, such as the pages' location
     */
    public static void main(String[] args) {
        SpringApplication.run(E2eServer.class, args);
    }

    /**
     * A protected form.
     *
     * @param email a field of the form, ignored
     * @return a fixed text the tests look for
     */
    @PostMapping("/sign-up")
    @HashtollRequired
    String signUp(@RequestParam("email") String email) {
        return "accepted";
    }
}
