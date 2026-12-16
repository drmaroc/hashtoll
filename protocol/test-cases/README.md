# Test cases

Made by [`../generate.mjs`](../generate.mjs); do not edit them by hand. The key they use is published on purpose and
must never be used outside tests.

Two kinds of file:

- **`issue.json`**: issuing. Given `key`, `now`, `settings`, and the `nonce`, `salt` and `counter` that are random in
  production, a server builds exactly `expected`. `expectedCanonicalJson` and `expectedDerivedKey` are the steps on
  the way, to find a mismatch quickly.
- **Every other file**: checking. Given `key`, `now`, `minimumSeconds` and the signatures already `used`, the server's
  decision on `answer` (the form field, as sent) is `expected`: `accepted` or `refused`. `description` says what the
  case exercises; the server itself never says why it refused.
