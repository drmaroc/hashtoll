---
title: "Plain Java"
description: "The hashtoll core for any Java application, with no dependency beyond the JDK."
sidebar_position: 4
---

`com.drmaroc.hashtoll:hashtoll-core` issues and checks challenges in any Java 21 application: a servlet, another web
framework, a message consumer. It depends on nothing but the JDK (SHA-256, HMAC). With Spring Boot, use the
[starter](./spring-boot.md), which wires all of this for you.

## Issue challenges

Create one `Challenges` per application and call `issue()` for each request to your challenge endpoint:

```java
SigningKey key = SigningKey.of(System.getenv("HASHTOLL_KEY"));   // at least 32 bytes
Clock clock = Clock.systemUTC();
Challenges challenges = new Challenges(key, Settings.DEFAULTS, clock);

// GET /hashtoll/challenge, with Cache-Control: no-store
String body = challenges.issue().toJson();
```

Issuing stores nothing and costs one key derivation, a few milliseconds with the defaults. The endpoint is public:
limit how often one client may call it.

## Check answers

Create one `Answers` per application, with the same key, and call `check` with the answer field of each protected
request before doing any of its work:

```java
Answers answers = new Answers(key, Settings.DEFAULTS, clock, new InMemoryUsedAnswers(clock));

if (!answers.check(request.getHeader("Hashtoll")).accepted()) {
    // refuse, the same way whatever the reason: 400
}
```

`check` never throws for anything the client controls: a missing, oversized or malformed field is a refusal. It
returns an `Outcome`: `ACCEPTED`, or the refusal of the first check that failed (`REFUSED_MALFORMED`,
`REFUSED_ALGORITHM`, `REFUSED_SIGNATURE`, `REFUSED_EXPIRED`, `REFUSED_TOO_FAST`, `REFUSED_WORK`, `REFUSED_REUSED`). Use
the outcome for metrics only: answer every refusal the same way, and never put the reason, the field or anything from
it in a response or a log line.

The signature is checked before the costly key derivation, so an answer the server did not sign costs it one HMAC.

## Settings

`Settings.DEFAULTS` is the protocol's defaults; change one value with `withCost`, `withCounterRange`, `withExpiry` or
`withMinimumTime`.

| | Default |
| --- | --- |
| Cost: PBKDF2 iterations per try | 5 000 |
| Secret counter range | 5 000 to 10 000 |
| Expiry | 10 minutes |
| Minimum time between issue and answer | 3 seconds |

`Challenges` writes the cost, counter and expiry into each challenge, signed; `Answers` reads only the minimum time.

## Used answers

An accepted answer is marked used in the same step, so it is accepted once. Where it is remembered is a `UsedAnswers`:

- `InMemoryUsedAnswers`, for one instance. It holds 100 000 used challenges by default and fails closed: when full, it
  refuses every answer until some expire.
- Your own, for several instances: `markUsed(signature, expiresAt)` must be atomic across them (an insert into a table
  whose primary key is the signature, for example), and `purgeExpired(now)` forgets what expired more than
  `UsedAnswers.PURGE_GRACE` ago.

Call `purgeExpired` on a schedule, every minute for example.

## Changing the key

Construct `Answers` with the new key and the old one as `previousKey`, and issue with the new key from the same moment.
Keep the old key until every challenge it signed has expired, one expiry after the switch:

```java
Answers answers = new Answers(newKey, oldKey, Settings.DEFAULTS, clock, used);
```

## API reference

The [Javadoc of `hashtoll-core`](pathname:///api/java/core/index.html) describes every public type and member.
