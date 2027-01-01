---
title: "Protocol"
description: "The contract between a server and the browser: the challenge, the work and the checks."
sidebar_position: 9
custom_edit_url: https://github.com/drmaroc/hashtoll/blob/v0.3.0/protocol/README.md
---

<!-- Generated from protocol/README.md by scripts/sync-docs.mjs: edit that file, not this one. -->
The contract between the server packages and the browser packages. A reader can implement either side from this page
alone; the [test cases](https://github.com/drmaroc/hashtoll/tree/v0.3.0/protocol/test-cases) settle anything it leaves unclear.

The format is the one the [ALTCHA](https://altcha.org) widget **3.9.2** uses natively (its "v2" challenge format),
restricted to one algorithm, `PBKDF2/SHA-256`, so that a server needs nothing beyond its platform's standard
cryptography. The browser packages pin that widget version; a new widget version is adopted only with this page and
the test cases.

## Roles

- **Server**: issues challenges, checks answers, remembers used challenges until they expire. Holds a key.
- **Client**: a browser (or an app) that fetches a challenge, solves it and sends the answer with a form.

## Notation

- `hex(b)`: bytes as lowercase hexadecimal, two characters per byte. Every hex value in this protocol is lowercase.
- `uint32be(n)`: `n` as 4 bytes, big-endian.
- `||`: concatenation of bytes.
- `PBKDF2(password, salt, iterations, length)`: PBKDF2 with HMAC-SHA-256 (RFC 8018), `length` bytes.
- `HMAC(key, message)`: HMAC-SHA-256 (RFC 2104).
- Times are Unix seconds, whole numbers.
- `key`: the server's key, a string of at least 32 bytes in UTF-8. Wherever it is used, its UTF-8 bytes are the HMAC
  key.

## 1. Challenge

The server answers a challenge request with JSON (`Content-Type: application/json`, `Cache-Control: no-store`):

```json
{
  "parameters": {
    "algorithm": "PBKDF2/SHA-256",
    "cost": 5000,
    "data": { "issuedAt": 1767225600 },
    "expiresAt": 1767226200,
    "keyLength": 32,
    "keyPrefix": "25d3438396c4327e77335c1579731d52",
    "nonce": "6c3a0f1e9b2d4c5a8e7f60718293a4b5",
    "salt": "0f1e2d3c4b5a69788796a5b4c3d2e1f0"
  },
  "signature": "48f6aab4071e11b6c308703854de4281724aacac406baa96cbeb59de3f153215"
}
```

| Field | Value |
| --- | --- |
| `algorithm` | `PBKDF2/SHA-256`, always |
| `cost` | PBKDF2 iterations (setting, default 5 000) |
| `data.issuedAt` | `now` when issued |
| `expiresAt` | `now` + expiry (setting, default 600 seconds) |
| `keyLength` | `32`, always |
| `nonce` | `hex` of 16 random bytes |
| `salt` | `hex` of 16 random bytes |
| `keyPrefix` | `hex` of the first 16 bytes of `PBKDF2(bytes(nonce) \|\| uint32be(counter), bytes(salt), cost, 32)` |
| `signature` | `hex(HMAC(key, canonical(parameters)))` |

`counter` is a secret integer drawn uniformly at random, with a cryptographically secure generator, from the counter
range (setting, default 5 000 to 10 000 inclusive). It is not sent and not stored: the client's work is to find it.

`canonical(parameters)` is the JSON text of `parameters` with the keys of every object sorted by code point, no
whitespace, integers as plain decimal digits and strings without escapes (every string value here is ASCII without
`"` or `\`; `/` is not escaped). It is exactly what JavaScript's `JSON.stringify` writes for the object with its keys
sorted. For the challenge above:

```
{"algorithm":"PBKDF2/SHA-256","cost":5000,"data":{"issuedAt":1767225600},"expiresAt":1767226200,"keyLength":32,"keyPrefix":"25d3438396c4327e77335c1579731d52","nonce":"6c3a0f1e9b2d4c5a8e7f60718293a4b5","salt":"0f1e2d3c4b5a69788796a5b4c3d2e1f0"}
```

Issuing costs one key derivation and stores nothing.

## 2. Work

The client tries `counter = 0, 1, 2, …` (the widget spreads them over several workers) until
`hex(PBKDF2(bytes(nonce) || uint32be(counter), bytes(salt), cost, keyLength))` starts with `keyPrefix`. That value
is `derivedKey`.

It then sends, in one form field (named `hashtoll` unless the application chooses another name), the answer:

```
base64( JSON { "challenge": { "parameters": …, "signature": … }, "solution": { "counter": …, "derivedKey": …, "time": … } } )
```

`challenge` is the challenge exactly as received. `time` is how long solving took, in milliseconds, possibly with a
fraction; it is optional and the server ignores it. `base64` is RFC 4648 section 4: standard alphabet, with padding.

## 3. Check

The server decides with this information only: the answer, its key, `now`, the minimum time (setting, default
3 seconds) and the challenges it has marked used. It refuses the answer when any check fails, in this order:

1. **Shape.** The field decodes as base64, then as UTF-8 JSON, to an object with exactly the members `challenge`
   and `solution`, where no object, at any depth, has the same member twice, and:
   - `challenge` has exactly `parameters` and `signature`; `signature` is 64 hex characters;
   - `parameters` has exactly the members of section 1, each of the type shown there: `cost`, `expiresAt` and
     `data.issuedAt` positive integers, `keyLength` an integer, `nonce` and `salt` 32 hex characters, `keyPrefix`
     32 hex characters, `algorithm` a string; `data` has exactly `issuedAt`;
   - `solution` has `counter` and `derivedKey`, and may have `time`, nothing else; `counter` is an integer from 0 to
     4 294 967 295 written as plain digits (no fraction, no exponent); `derivedKey` is 64 hex characters; `time`, when
     present, is a number.
2. **Algorithm.** `algorithm` is `PBKDF2/SHA-256` and `keyLength` is 32.
3. **Signature.** `signature` equals `hex(HMAC(key, canonical(parameters)))`, compared in constant time. This comes
   before the costly derivation, so an answer the server did not sign costs it one HMAC.
4. **Expiry.** `now` ≤ `expiresAt`.
5. **Minimum time.** `now` − `data.issuedAt` ≥ the minimum time.
6. **Work.** `derivedKey` equals `hex(PBKDF2(bytes(nonce) || uint32be(counter), bytes(salt), cost, 32))`, compared in
   constant time, and starts with `keyPrefix`.
7. **Reuse.** `signature` is not marked used. Checking and marking are one atomic step: of two answers to the same
   challenge, at most one is accepted.

When all pass, the server marks `signature` used and accepts. It must keep the mark as long as the answer could
still pass check 4: `now` counts whole seconds, so that is until one second after `expiresAt`, and, with several
servers, as long again as their clocks may differ. Keeping it one minute past `expiresAt` covers both.

There is **one refusal** for every failed check. A server tells neither the client nor its logs which check failed:
a client learns nothing it could use to adjust, and a log holds counts and outcomes only, never the answer.

## Settings

| Setting | Default | A server may |
| --- | --- | --- |
| `cost` | 5 000 | Raise or lower it: more iterations make each try slower for clients and checking slower for the server |
| Counter range | 5 000 to 10 000 | Move it: the client's expected work is about the counter's value times `cost` |
| Expiry | 600 seconds | Change it; used challenges are kept this long |
| Minimum time | 3 seconds | Change it, or set 0 to turn the check off |

The algorithm, `keyLength`, the nonce, salt and prefix lengths are fixed. Changing a setting affects only challenges
issued afterwards, except the minimum time, which applies at checking.

## Test cases

[`test-cases/`](https://github.com/drmaroc/hashtoll/tree/v0.3.0/protocol/test-cases) holds the cases every implementation runs, made by [`generate.mjs`](https://github.com/drmaroc/hashtoll/blob/v0.3.0/protocol/generate.mjs) from
a published test key and a fixed clock. After any change to this page, run:

```bash
node protocol/generate.mjs
```

CI regenerates them and fails if the committed cases differ.

## Credit

The challenge format is ALTCHA's, used under the MIT License: see [`NOTICE`](https://github.com/drmaroc/hashtoll/blob/v0.3.0/NOTICE).
