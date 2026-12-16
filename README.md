# hashtoll

A self-hosted proof of work that refuses automated form submissions. Before a form is sent, the browser spends about
a second finding the number that solves a challenge the server signed; the server checks the answer and refuses the
request when it is wrong, forged, expired, too fast or used before. Nothing to solve for the visitor, no third party,
no cookie, nothing personal stored.

It makes mass submission costly. It does not stop a person filling a form by hand: pair it with a rate limit.

## Packages

All released together, at one version.

| Package | For |
| --- | --- |
| `com.drmaroc.hashtoll:hashtoll-core` | Issuing and checking challenges in any Java application; no dependency |
| `com.drmaroc.hashtoll:hashtoll-spring-boot-starter` | Spring Boot: settings, the challenge endpoint, a guard for protected endpoints, stores for used answers |
| `@drmaroc/hashtoll` | The browser: fetching a challenge and producing the answer a form sends; no framework |
| `@drmaroc/hashtoll-react` | A React component for forms, usable in Next.js client components |

The browser packages wrap the open-source [ALTCHA](https://altcha.org) widget, whose challenge format the protocol
follows: see [`protocol/`](protocol/README.md).

## Status

Under construction: the protocol, then the Java packages, then the browser packages. Nothing is released yet.

## Building

```bash
./mvnw verify                                  # Java packages
(cd typescript && npm ci && npm run build && npm test)   # browser packages
./mvnw -pl java/e2e-server -am package -DskipTests && (cd typescript && npm run e2e)   # browser tests
```

Java 21 or later, Node 22 or later.

## License

[Apache License 2.0](LICENSE).
