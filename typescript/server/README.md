# @drmaroc/hashtoll-server

hashtoll on a JavaScript server: issues the challenges browsers solve, and checks the answers forms send back. It
follows [the protocol](https://github.com/drmaroc/hashtoll/blob/master/protocol/README.md), uses Web Crypto only and has
no dependency. Node 22 or later, ESM only, with type definitions.

```ts
import { InMemoryUsedAnswers, createHashtoll } from "@drmaroc/hashtoll-server";

const hashtoll = createHashtoll({
  key: process.env.HASHTOLL_KEY!, // 32 random bytes or more, from the environment or a secret store
  usedAnswers: new InMemoryUsedAnswers(), // a single process only, see below
});

// The challenge endpoint: send it as JSON, with Cache-Control: no-store.
const challenge = await hashtoll.issue();

// A protected request: check first, before any other work.
const { accepted } = await hashtoll.check(form.get("hashtoll"));
```

Answer every refusal in the same way. The result does not say which check failed, on purpose.

The challenge endpoint is usually public and each challenge costs a key derivation: limit how often one client may call
it.

## Used answers

Each answer is accepted once, which takes a store that remembers the used ones.

**`InMemoryUsedAnswers` is for an application that runs as a single process.** On serverless, in a cluster or with
several instances, each has its own memory, and the same answer could be accepted once by each. Give `createHashtoll` a
store they all share instead, by implementing `UsedAnswers`: one method, `markUsed(signature, keepUntil)`, which must
check and mark in one atomic step.

When the store fails, the answer is refused. Pass `onStoreError` to log or count those failures.

## Settings

| Setting | Default | |
| --- | --- | --- |
| `cost` | `5000` | PBKDF2 iterations for each try |
| `counterMin`, `counterMax` | `5000`, `10000` | The range of the secret counter: the client's work is about the counter times `cost` |
| `expirySeconds` | `600` | How long a challenge can be answered |
| `minimumSeconds` | `3` | How soon after issue an answer is accepted at the earliest; `0` turns the check off |

To change the key, pass the new one as `key` and the old one as `previousKey`, and remove the old one after one expiry.

## License

Apache License 2.0.
