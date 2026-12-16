/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll.spring;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.drmaroc.hashtoll.spring.sample.SampleApplication;
import io.micrometer.core.instrument.MeterRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

/**
 * The starter in a running Spring MVC application: the endpoint and the guard, through HTTP, with the application's
 * filters registered as a server would.
 */
@AutoConfigureMockMvc
@SpringBootTest(classes = SampleApplication.class, properties = "spring.mvc.problemdetails.enabled=true")
class GuardedEndpointsTest {

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("hashtoll.key", () -> TestAnswers.KEY);
        registry.add(SampleApplication.NOW_PROPERTY, () -> TestAnswers.NOW);
    }

    @Autowired
    MeterRegistry meters;

    @Autowired
    MockMvc mvc;

    @Test
    void servesChallengesThatAreNotCached() throws Exception {
        mvc.perform(get("/hashtoll/challenge"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.parameters.algorithm").value("PBKDF2/SHA-256"))
                .andExpect(jsonPath("$.parameters.cost").value(5000))
                .andExpect(jsonPath("$.parameters.data.issuedAt").value(TestAnswers.NOW))
                .andExpect(jsonPath("$.parameters.expiresAt").value(TestAnswers.NOW + 600))
                .andExpect(jsonPath("$.signature").isString());
    }

    @Test
    void acceptsTheSharedCaseAnswerOnce() throws Exception {
        mvc.perform(post("/no-body").header("Hashtoll", TestAnswers.SHARED_VALID_ANSWER))
                .andExpect(status().isOk())
                .andExpect(content().string("ran"));
        expectRefused(mvc.perform(post("/no-body").header("Hashtoll", TestAnswers.SHARED_VALID_ANSWER)));
    }

    @Test
    void readsTheAnswerFromAFormField() throws Exception {
        mvc.perform(post("/form").contentType(MediaType.APPLICATION_FORM_URLENCODED)
                        .param("name", "Ada").param("hashtoll", TestAnswers.fresh()))
                .andExpect(status().isOk())
                .andExpect(content().string("form Ada"));
    }

    @Test
    void readsTheAnswerFromAJsonBodyAndPassesTheBodyOnIntact() throws Exception {
        String body = "{\"name\":\"Ada\",\"hashtoll\":\"" + TestAnswers.fresh() + "\",\"nested\":{\"n\":1}}";
        mvc.perform(post("/json").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Ada"))
                .andExpect(jsonPath("$.nested.n").value(1));
    }

    @Test
    void prefersTheHeaderToTheBody() throws Exception {
        mvc.perform(post("/json").header("Hashtoll", TestAnswers.fresh())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Ada\"}"))
                .andExpect(status().isOk());
    }

    @Test
    void refusesAJsonBodyWithoutAnswer() throws Exception {
        expectRefused(mvc.perform(post("/json").contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Ada\"}")));
        expectRefused(mvc.perform(post("/json").contentType(MediaType.APPLICATION_JSON).content("[1,2]")));
        expectRefused(mvc.perform(post("/json").contentType(MediaType.APPLICATION_JSON)
                .content("{\"hashtoll\":42}")));
    }

    @Test
    void readsTheAnswerFromAJsonBodyOfAnyJsonType() throws Exception {
        mvc.perform(post("/json").contentType("application/vnd.sample+json; charset=UTF-8")
                        .content("{\"name\":\"Ada\",\"hashtoll\":\"" + TestAnswers.fresh() + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Ada"));
    }

    @Test
    void readsNoBodyThatIsNotJson() throws Exception {
        String body = "{\"hashtoll\":\"" + TestAnswers.fresh() + "\"}";
        expectRefused(mvc.perform(post("/optional-body").contentType(MediaType.TEXT_PLAIN).content(body)));
        expectRefused(mvc.perform(post("/optional-body").content(body)));
        expectRefused(mvc.perform(post("/optional-body").contentType("not a media type").content(body)));
    }

    @Test
    void acceptsAJsonBodyUpToTheLimit() throws Exception {
        String answer = TestAnswers.fresh();
        String body = paddedJson(answer, 64 * 1024);
        assertThat(body).hasSize(64 * 1024);
        mvc.perform(post("/json").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk());
    }

    @Test
    void refusesAJsonBodyOverTheLimitEvenWithAGoodAnswer() throws Exception {
        String answer = TestAnswers.fresh();
        expectRefused(mvc.perform(post("/json").contentType(MediaType.APPLICATION_JSON)
                .content(paddedJson(answer, 64 * 1024 + 1))));
        // The answer was never read, so it is still good: in the header, the same large body goes through.
        mvc.perform(post("/json").header("Hashtoll", answer).contentType(MediaType.APPLICATION_JSON)
                        .content(paddedJson(answer, 64 * 1024 + 1)))
                .andExpect(status().isOk());
    }

    /** A JSON object of exactly {@code length} bytes carrying {@code answer}. */
    private static String paddedJson(String answer, int length) {
        String start = "{\"hashtoll\":\"" + answer + "\",\"padding\":\"";
        String end = "\"}";
        return start + "x".repeat(length - start.length() - end.length()) + end;
    }

    @Test
    void refusesAnEmptyBodyEvenWhenTheBodyIsOptional() throws Exception {
        expectRefused(mvc.perform(post("/optional-body")));
        expectRefused(mvc.perform(post("/optional-body").contentType(MediaType.APPLICATION_JSON)));
    }

    @Test
    void neverRunsAGuardedHandlerWhoseBodyArgumentSpringWouldLeaveNull() throws Exception {
        // No Content-Type and no body: Spring binds null without reading anything, so the check must not depend on it.
        expectRefused(mvc.perform(post("/optional-object")));
        expectRefused(mvc.perform(post("/entity")));
        expectRefused(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .delete("/optional-object").contentType("application/x-unknown").content("x")));

        mvc.perform(post("/optional-object").header("Hashtoll", TestAnswers.fresh())).andExpect(status().isOk());
        mvc.perform(post("/entity").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"hashtoll\":\"" + TestAnswers.fresh() + "\"}"))
                .andExpect(status().isOk());
    }

    @Test
    void checksAnAsyncHandlerOnceAndLetsItsCompletionThrough() throws Exception {
        MvcResult started = mvc.perform(post("/async").header("Hashtoll", TestAnswers.fresh()))
                .andExpect(request().asyncStarted())
                .andReturn();
        mvc.perform(asyncDispatch(started))
                .andExpect(status().isOk())
                .andExpect(content().string("async ran"));
    }

    @Test
    void refusesAHandlerWithoutBodyWhenNoAnswerIsSent() throws Exception {
        expectRefused(mvc.perform(post("/no-body")));
        expectRefused(mvc.perform(post("/class-level")));
        expectRefused(mvc.perform(post("/form").contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .param("name", "Ada")));
    }

    @Test
    void appliesTheAnnotationOnAClass() throws Exception {
        mvc.perform(post("/class-level").header("Hashtoll", TestAnswers.fresh()))
                .andExpect(status().isOk());
    }

    @Test
    void refusesEveryReasonWithTheSameResponse() throws Exception {
        String tampered = TestAnswers.fresh().substring(4);
        String fresh = TestAnswers.fresh();
        mvc.perform(post("/no-body").header("Hashtoll", fresh)).andExpect(status().isOk());

        String malformed = expectRefused(mvc.perform(post("/no-body").header("Hashtoll", "not an answer")));
        String reused = expectRefused(mvc.perform(post("/no-body").header("Hashtoll", fresh)));
        String broken = expectRefused(mvc.perform(post("/no-body").header("Hashtoll", tampered)));
        String missing = expectRefused(mvc.perform(post("/no-body")));

        assertThat(reused).isEqualTo(malformed).isEqualTo(broken).isEqualTo(missing);
    }

    @Test
    void leavesUnmarkedHandlersAlone() throws Exception {
        mvc.perform(post("/plain")).andExpect(status().isOk()).andExpect(content().string("plain"));
    }

    @Test
    void countsIssuedAndCheckedByOutcome() throws Exception {
        double issued = count(HashtollMetrics.ISSUED, null);
        double accepted = count(HashtollMetrics.CHECKED, "accepted");
        double malformed = count(HashtollMetrics.CHECKED, "refused_malformed");

        mvc.perform(get("/hashtoll/challenge"));
        mvc.perform(post("/no-body").header("Hashtoll", TestAnswers.fresh()));
        mvc.perform(post("/no-body").header("Hashtoll", "x"));

        assertThat(count(HashtollMetrics.ISSUED, null)).isEqualTo(issued + 1);
        assertThat(count(HashtollMetrics.CHECKED, "accepted")).isEqualTo(accepted + 1);
        assertThat(count(HashtollMetrics.CHECKED, "refused_malformed")).isEqualTo(malformed + 1);
    }

    private double count(String name, String outcome) {
        var search = meters.find(name);
        if (outcome != null) {
            search = search.tag("outcome", outcome);
        }
        var counter = search.counter();
        return counter == null ? 0 : counter.count();
    }

    /** Expects the one refusal, and returns its body. */
    private static String expectRefused(ResultActions result) throws Exception {
        return result.andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(HashtollRefusedException.CODE))
                .andExpect(jsonPath("$.detail").value(HashtollRefusedException.DETAIL))
                .andReturn().getResponse().getContentAsString();
    }
}
