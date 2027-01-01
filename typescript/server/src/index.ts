/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * hashtoll on a JavaScript server: issue challenges, and check the answers forms send back.
 *
 * {@link createHashtoll} does both. It needs the server's key and a {@link UsedAnswers} store, which remembers the
 * challenges already used: {@link InMemoryUsedAnswers} for a single process; {@link RedisUsedAnswers},
 * {@link PostgresUsedAnswers} or your own, shared by every instance, otherwise.
 *
 * The protocol is `protocol/README.md` at the root of the repository.
 *
 * @module
 */

export type { Challenge, ChallengeParameters } from "./challenge.js";
export {
  MIN_KEY_BYTES,
  createHashtoll,
  type CheckResult,
  type HashtollOptions,
  type HashtollServer,
} from "./hashtoll.js";
export { PostgresUsedAnswers, type PostgresUsedAnswersOptions, type SqlExecutor } from "./postgres-used-answers.js";
export { RedisUsedAnswers, type RedisCommandSender, type RedisUsedAnswersOptions } from "./redis-used-answers.js";
export { REFUSAL, refusalResponse } from "./refusal.js";
export { DEFAULT_SETTINGS, MAX_COUNTER, type Settings } from "./settings.js";
export {
  DEFAULT_MAX_SIZE,
  InMemoryUsedAnswers,
  type InMemoryUsedAnswersOptions,
  type UsedAnswers,
} from "./used-answers.js";
