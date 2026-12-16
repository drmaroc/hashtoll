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

## Installing

Every package is released at the same version, to GitHub Packages: see the
[releases](https://github.com/drmaroc/hashtoll/releases). Both registries need a GitHub token with `read:packages`;
keep it in a CI secret or your own settings, never in a repository.

**Java** (Java 21 or later). In `~/.m2/settings.xml`, a server `github` with your user name and the token; in the
pom:

```xml
<repositories>
  <repository>
    <id>github</id>
    <url>https://maven.pkg.github.com/drmaroc/hashtoll</url>
    <snapshots><enabled>false</enabled></snapshots>
  </repository>
</repositories>

<dependency>
  <groupId>com.drmaroc.hashtoll</groupId>
  <artifactId>hashtoll-spring-boot-starter</artifactId> <!-- or hashtoll-core, without Spring -->
  <version>0.1.0</version>
</dependency>
```

**Browser** (Node 22 or later to build). In the project's `.npmrc`, with the token in the environment:

```ini
@drmaroc:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

```bash
npm install @drmaroc/hashtoll-react@0.1.0   # React; or @drmaroc/hashtoll, without a framework
```

Each package's README says how to use it: [Spring Boot starter](java/spring-boot-starter/src/main/java/com/drmaroc/hashtoll/spring/package-info.java),
[`@drmaroc/hashtoll`](typescript/core/README.md), [`@drmaroc/hashtoll-react`](typescript/react/README.md).

## Releasing

Actions → **Release · prepare** → Run workflow, from `master`. It opens a release pull request with the version the
Conventional Commits call for (below 1.0, a breaking change bumps the minor and anything else the patch) and the
release notes; edit the notes in its description if needed. Merging it tags the version, publishes the notes as a
GitHub release and publishes the four packages, then opens a pull request that moves `master` to the next development
version (the next patch, as a snapshot): merge it. A failed publication is resumed with "Re-run failed jobs".

## Building

```bash
./mvnw verify                                  # Java packages
(cd typescript && npm ci && npm run build && npm test)   # browser packages
./mvnw -pl java/e2e-server -am package -DskipTests && (cd typescript && npm run e2e)   # browser tests
```

Java 21 or later, Node 22 or later.

## License

[Apache License 2.0](LICENSE).
