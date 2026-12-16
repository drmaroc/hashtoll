# hashtoll protocol

Draft. The exact encoding is pinned to one version of the ALTCHA widget before the first release; until then the
sections marked *to pin* may change.

## Roles

- **Server**: issues challenges, checks answers, remembers used ones until they expire. Holds a signing key.
- **Client**: a browser (or an app) that fetches a challenge, solves it and sends the answer with a form.

## 1. Challenge

The server answers a challenge request with:

| Field | Meaning |
| --- | --- |
| `algorithm` | `SHA-256` |
| `salt` | Random, at least 12 bytes, hex; carries its parameters as a query string: `expires` (Unix seconds) and `issued` (Unix seconds) — *to pin* |
| `challenge` | `hex(SHA-256(salt + n))` for a secret `n` in `0..maxnumber` |
| `maxnumber` | The largest `n` the client tries |
| `signature` | `hex(HMAC-SHA-256(key, challenge))` |

The server stores nothing when issuing.

## 2. Work

The client tries `n = 0, 1, 2, …` up to `maxnumber` until `hex(SHA-256(salt + n))` equals `challenge`, then sends, in
one form field, `base64(JSON)` of `{ algorithm, challenge, number, salt, signature }` — *to pin*.

## 3. Check

The server refuses the answer — one refusal for every reason, so a client learns nothing — when:

1. the field is missing or cannot be decoded;
2. `algorithm` is not one the server accepts;
3. `hex(SHA-256(salt + number))` differs from `challenge`;
4. `signature` differs from `hex(HMAC-SHA-256(key, challenge))` (compared in constant time);
5. `expires` has passed;
6. less than the minimum time has passed since `issued`;
7. `challenge` was used before.

Otherwise it marks `challenge` used until `expires` and accepts.

## Defaults

| Setting | Default |
| --- | --- |
| `maxnumber` | 100 000 |
| Expiry | 10 minutes |
| Minimum time | 3 seconds |

## Test cases

[`test-cases/`](test-cases) holds challenges and answers with a fixed test key, each with the result expected: valid,
tampered hash, forged signature, expired, too fast, reused. The Java and TypeScript tests both run them, so the two
sides cannot drift apart. The test key is published on purpose and must never be used outside tests.
