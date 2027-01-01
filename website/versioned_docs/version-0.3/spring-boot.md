---
title: "Spring Boot"
description: "The hashtoll Spring Boot starter: settings, the challenge endpoint, the guard, stores and metrics."
sidebar_position: 3
---

`com.drmaroc.hashtoll:hashtoll-spring-boot-starter`, for Spring Boot 4 and Java 21 or later. It binds the settings,
serves challenges, guards the endpoints that require an answer, and remembers used challenges until they expire.

## Using it

1. Add the starter (see [Getting started](./getting-started.md#1-install)) and set the key, from the environment or a
   secret store:

   ```properties
   hashtoll.key=${HASHTOLL_KEY}
   ```

   The application does not start without it, or with one shorter than 32 bytes.

2. Mark the handlers that need an answer with `@HashtollRequired`, on the method or on the class:

   ```java
   @PostMapping("/sign-up")
   @HashtollRequired
   ResponseEntity<Void> signUp(@RequestBody SignUp form) { … }
   ```

3. Let the browser fetch `GET /hashtoll/challenge` (permit it in Spring Security; it is public) and send the answer in
   the `Hashtoll` header, or as the `hashtoll` field of the form or JSON body.

## Where the answer is read

For each guarded request, before the handler and its arguments, the starter looks for the answer in this order:

1. the `Hashtoll` header;
2. for a form (`application/x-www-form-urlencoded` or `multipart/form-data`), the `hashtoll` field;
3. for a JSON body (`application/json` or `application/*+json`), the top-level `hashtoll` member. The body is read up to
   `hashtoll.max-body-size` (64 KB by default); a larger one is refused, and not read at all when it declares its
   length. The handler still receives the whole body.

No answer is a refusal. A request is checked once: async completions and forwards of an accepted request go through.

## Refusals

A missing or refused answer stops the request with `HashtollRefusedException`: `400`, the same for every reason. With
`spring.mvc.problemdetails.enabled=true`, the body is a problem detail with the code `HASHTOLL_FAILED`:

```json
{
  "type": "about:blank",
  "title": "Bad Request",
  "status": 400,
  "detail": "The request could not be verified. Reload the page and try again.",
  "code": "HASHTOLL_FAILED"
}
```

Which check refused is counted in metrics only. The starter writes no log line about a request, and never an answer,
an address or form content.

When the store of used challenges fails, the answer is refused like any other, with a warning in the log and the
`error` outcome in metrics: answering with a server error would tell a client its answer passed every other check.

## Other entry points

`HashtollGuard` is a bean: inject it to protect something that is not a Spring MVC handler, a message listener for
example.

```java
guard.require(message.getHeader("hashtoll"));   // throws HashtollRefusedException when refused
```

## Settings

Only `hashtoll.key` is required.

| Setting | Default | |
| --- | --- | --- |
| `hashtoll.enabled` | `true` | `false` turns off the endpoint and the guard: endpoints marked `@HashtollRequired` are then no longer protected |
| `hashtoll.key` | (required) | The signing key, at least 32 bytes in UTF-8; the same on every instance |
| `hashtoll.previous-key` | none | A key being retired, still accepted for the challenges it signed (see below) |
| `hashtoll.cost` | `5000` | PBKDF2 iterations per try |
| `hashtoll.counter-min` | `5000` | The smallest secret counter |
| `hashtoll.counter-max` | `10000` | The largest secret counter |
| `hashtoll.expiry` | `10m` | How long a challenge can be answered |
| `hashtoll.minimum-time` | `3s` | How soon after issue an answer is accepted at the earliest; `0` turns the check off |
| `hashtoll.challenge-path` | `/hashtoll/challenge` | The path of the challenge endpoint (`GET`) |
| `hashtoll.header` | `Hashtoll` | The request header that may carry the answer |
| `hashtoll.field` | `hashtoll` | The form field, or top-level JSON member, that may carry the answer |
| `hashtoll.max-body-size` | `64KB` | The largest JSON body read to find the answer, from 1 B to 1 GB |
| `hashtoll.store` | `memory` | Where used challenges are remembered: `memory` or `jdbc` |
| `hashtoll.purge-interval` | `1m` | How often expired used challenges are forgotten |
| `hashtoll.memory.max-size` | `100000` | The most used challenges the memory store holds; when full, answers are refused |
| `hashtoll.jdbc.table` | `hashtoll_used_answer` | The JDBC store's table, optionally qualified by its schema |

`HashtollProperties.toString()` never shows the keys.

### Changing the key

Set the new key as `hashtoll.key` and the old one as `hashtoll.previous-key`, on every instance at once. Challenges the
old key signed are still accepted until they expire; after one `hashtoll.expiry`, remove `hashtoll.previous-key`.

## Stores

Each accepted challenge is remembered until it expires, so it cannot be used twice.

**Memory** (`hashtoll.store=memory`, the default): in the process, for an application running one instance; lost on
restart. It fails closed: once it holds `hashtoll.memory.max-size` used challenges, every answer is refused until some
expire.

**JDBC** (`hashtoll.store=jdbc`): a table shared by every instance. Needs `spring-jdbc` and exactly one `DataSource`.
Create the table with your migrations, from one of the two files the starter ships:

- Liquibase: include `com/drmaroc/hashtoll/spring/jdbc/hashtoll-changelog.yaml` from your changelog;
- plain SQL: `com/drmaroc/hashtoll/spring/jdbc/schema.sql`.

```yaml
databaseChangeLog:
  - include:
      file: com/drmaroc/hashtoll/spring/jdbc/hashtoll-changelog.yaml
```

The table holds a challenge's signature and when it expires: no personal data. Rows are deleted one minute after they
expire. Check answers outside your transactions, as `@HashtollRequired` does: a challenge marked used in a transaction
that is rolled back can be used again. Inside a transaction on the same `DataSource`, the row is inserted under a
savepoint, so a reused challenge does not abort the transaction.

To keep used challenges somewhere else, define a bean implementing `com.drmaroc.hashtoll.UsedAnswers`.

## Metrics

With Micrometer, two counters:

| Counter | Tags |
| --- | --- |
| `hashtoll.challenges.issued` | |
| `hashtoll.answers.checked` | `outcome`: `accepted`, `refused_malformed`, `refused_algorithm`, `refused_signature`, `refused_expired`, `refused_too_fast`, `refused_work`, `refused_reused`, or `error` when the store failed |

## Behind a proxy

The starter does not look at addresses. Rate-limit by address in front of the application or in it, and trust
forwarded addresses only from your own proxy. See [Security](./security.md).

## Testing

`com.drmaroc.hashtoll:hashtoll-test` makes answers in your tests the way a browser does. Add it with the starter's
version, in test scope only:

```xml
<dependency>
  <groupId>com.drmaroc.hashtoll</groupId>
  <artifactId>hashtoll-test</artifactId>
  <version>${hashtoll.version}</version> <!-- the starter's version -->
  <scope>test</scope>
</dependency>
```

`HashtollSolver.fresh(key)` returns a fresh answer for an application running with `key`: a cheap challenge signed
with it, issued 5 minutes ago and valid for an hour, then solved in milliseconds. It passes any
`hashtoll.minimum-time` under 5 minutes. When the application has a `Clock` bean, pass that clock:
`fresh(key, clock)`.

```java
@SpringBootTest(properties = "hashtoll.key=" + TEST_KEY)
@AutoConfigureMockMvc
class SignUpTest {

    @Autowired
    MockMvc mvc;

    @Test
    void refusesAReusedAnswer() throws Exception {
        String answer = HashtollSolver.fresh(TEST_KEY);
        mvc.perform(post("/sign-up").header("Hashtoll", answer).contentType(APPLICATION_JSON).content(form))
                .andExpect(status().isCreated());
        mvc.perform(post("/sign-up").header("Hashtoll", answer).contentType(APPLICATION_JSON).content(form))
                .andExpect(status().isBadRequest());
    }
}
```

Use a test key of at least 32 bytes, never the production one. An answer made with another key is refused, for
testing a forged answer; `HashtollSolver.solve(challenge)` answers a challenge your test got from the endpoint.

Two things to know:

- **MockMvc built by hand.** `@AutoConfigureMockMvc` applies the starter's filters. With
  `MockMvcBuilders.webAppContextSetup(context)`, add the filter of the `hashtollRereadableBodyFilter` registration,
  or an answer sent in a JSON body is not read (MockMvc does not apply `FilterRegistrationBean`s). The header and
  form fields work either way.

  ```java
  FilterRegistrationBean<?> body = context.getBean("hashtollRereadableBodyFilter", FilterRegistrationBean.class);
  MockMvc mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(body.getFilter()).build();
  ```

- **JDBC store in a test transaction.** In a `@Transactional` test, the check runs in the test's transaction: the
  challenges it marks used are rolled back with the test's data, and a reused answer is refused without aborting the
  transaction, so the test can keep using the database.

The [Javadoc of `hashtoll-test`](pathname:///api/java/test/index.html) describes the solver.

## API reference

The [Javadoc of `hashtoll-spring-boot-starter`](pathname:///api/java/spring-boot-starter/index.html) describes every
public type and member.
