---
title: "Security"
description: "What hashtoll protects against, what to set up around it, and how to report a vulnerability."
sidebar_position: 10
custom_edit_url: https://github.com/drmaroc/hashtoll/blob/v0.3.0/SECURITY.md
---

<!-- Generated from SECURITY.md by scripts/sync-docs.mjs: edit that file, not this one. -->
## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting on this repository
(**Security → Report a vulnerability**). Include what is affected, how to reproduce it and the impact you see.

We answer within five working days and agree a disclosure date with you once a fix is ready.

## Supported versions

Only the latest release receives security fixes.

## What this project does and does not protect against

hashtoll makes automated submission costly; it does not tell a person from a program. A person filling a form by
hand, or someone willing to pay the computing for many answers, still gets through: use it with a rate limit. Its
security rests on the signing key staying secret and on each answer being accepted once; reading the code gives an
attacker nothing more.

What to set up around it:

- **A rate limit** on the challenge endpoint and on every protected endpoint. Each challenge and each answer costs
  the server one key derivation.
- **A shared store in production**: JDBC in Java, Redis or PostgreSQL in JavaScript. The memory store is each process's
  own, so several instances, or serverless functions, would each accept the same answer once. It fails closed: once
  full, it refuses every answer until the used ones expire.
- **The answer in the header for large bodies.** A body is read to find the answer only up to a limit, 64 KB by default
  (`hashtoll.max-body-size` for a JSON body in Spring Boot, `maxBodyBytes` for any body in JavaScript); a larger one is
  refused.
- **Labels you wrote.** The widget renders its `footer` label as HTML: never pass text from users or other untrusted
  sources to `setLabels`. The React component's `labels` are rendered as text.
