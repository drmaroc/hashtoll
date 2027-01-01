// SPDX-License-Identifier: Apache-2.0
//
// Regenerates protocol/test-cases/*.json from fixed inputs: a published test key, fixed nonces and salts, a fixed
// clock. Run it after any change to protocol/README.md:
//
//     node protocol/generate.mjs
//
// It uses only Node's own crypto, so the cases never depend on an implementation under test.

import { createHmac, pbkdf2Sync } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'test-cases');

// Published on purpose. Never use it outside tests.
const TEST_KEY = 'hashtoll-test-key-published-never-use-outside-tests';
const OTHER_KEY = 'another-key-that-did-not-sign-this-challenge';

const ISSUED_AT = 1767225600; // 2026-01-01T00:00:00Z
const EXPIRY_SECONDS = 600;
const MINIMUM_SECONDS = 3;
const COST = 5000;
const KEY_LENGTH = 32;
const NONCE = '6c3a0f1e9b2d4c5a8e7f60718293a4b5';
const SALT = '0f1e2d3c4b5a69788796a5b4c3d2e1f0';
const COUNTER = 7321;
const TIME = 812.4; // the widget reports how long solving took; the server ignores it

// --- the protocol, as protocol/README.md writes it ---------------------------------------------------------------

function sortKeys(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .filter((k) => value[k] !== undefined)
      .map((k) => [k, sortKeys(value[k])]),
  );
}

const canonicalJson = (value) => JSON.stringify(sortKeys(value));

function password(nonceHex, counter) {
  const counterBytes = Buffer.alloc(4);
  counterBytes.writeUInt32BE(counter);
  return Buffer.concat([Buffer.from(nonceHex, 'hex'), counterBytes]);
}

const deriveKey = (parameters, counter) =>
  pbkdf2Sync(password(parameters.nonce, counter), Buffer.from(parameters.salt, 'hex'), parameters.cost,
    parameters.keyLength, 'sha256').toString('hex');

const sign = (parameters, key) =>
  createHmac('sha256', Buffer.from(key, 'utf8')).update(canonicalJson(parameters), 'utf8').digest('hex');

function issue({ nonce = NONCE, salt = SALT, counter = COUNTER, issuedAt = ISSUED_AT, key = TEST_KEY } = {}) {
  const parameters = {
    algorithm: 'PBKDF2/SHA-256',
    cost: COST,
    data: { issuedAt },
    expiresAt: issuedAt + EXPIRY_SECONDS,
    keyLength: KEY_LENGTH,
    nonce,
    salt,
  };
  parameters.keyPrefix = deriveKey(parameters, counter).slice(0, KEY_LENGTH); // first 16 bytes, hex
  const sorted = sortKeys(parameters);
  return { parameters: sorted, signature: sign(sorted, key) };
}

// The answer as the widget builds it: base64(JSON) of the challenge it was given and its solution.
const answer = (challenge, solution) =>
  Buffer.from(JSON.stringify({ challenge, solution }), 'utf8').toString('base64');

const answerOfJsonText = (text) => Buffer.from(text, 'utf8').toString('base64');

// --- the cases ---------------------------------------------------------------------------------------------------

const challenge = issue();
const derivedKey = deriveKey(challenge.parameters, COUNTER);
const solution = { counter: COUNTER, derivedKey, time: TIME };
const goodAnswer = answer(challenge, solution);
const EXPIRES_AT = challenge.parameters.expiresAt;

function resigned(change, key = TEST_KEY) {
  const parameters = sortKeys(change(structuredClone(challenge.parameters)));
  return { parameters, signature: sign(parameters, key) };
}

const flipLastHex = (hex) => hex.slice(0, -1) + (hex.endsWith('0') ? '1' : '0');

const check = (name, description, expected, answerText, { now = ISSUED_AT + 10, used = [] } = {}) => ({
  name,
  case: {
    description,
    key: TEST_KEY,
    now,
    minimumSeconds: MINIMUM_SECONDS,
    used,
    answer: answerText,
    expected,
  },
});

const cases = [
  {
    name: 'issue',
    case: {
      description:
        'Issuing: from these inputs a server builds exactly this challenge. The nonce, salt and counter are random in ' +
        'production; here they are fixed so the result can be compared byte for byte.',
      key: TEST_KEY,
      now: ISSUED_AT,
      settings: { cost: COST, expirySeconds: EXPIRY_SECONDS },
      nonce: NONCE,
      salt: SALT,
      counter: COUNTER,
      expected: challenge,
      expectedCanonicalJson: canonicalJson(challenge.parameters),
      expectedDerivedKey: derivedKey,
    },
  },

  check('valid', 'A correct answer, checked 10 seconds after issue.', 'accepted', goodAnswer),
  check('valid-at-minimum-time', 'Exactly the minimum time after issue: accepted.', 'accepted', goodAnswer,
    { now: ISSUED_AT + MINIMUM_SECONDS }),
  check('valid-at-expiry', 'At the second the challenge expires: still accepted.', 'accepted', goodAnswer,
    { now: EXPIRES_AT }),
  check('valid-without-time', 'The solution may omit time.', 'accepted',
    answer(challenge, { counter: COUNTER, derivedKey })),

  check('too-fast', 'Sent less than the minimum time after issue.', 'refused', goodAnswer,
    { now: ISSUED_AT + MINIMUM_SECONDS - 1 }),
  check('expired', 'Sent one second after the challenge expired.', 'refused', goodAnswer, { now: EXPIRES_AT + 1 }),
  check('reused', 'A correct answer whose challenge was already used.', 'refused', goodAnswer,
    { used: [challenge.signature] }),

  check('tampered-derived-key', 'The derived key does not match the counter.', 'refused',
    answer(challenge, { ...solution, derivedKey: flipLastHex(derivedKey) })),
  check('wrong-counter', 'The derived key matches its counter but does not start with keyPrefix.', 'refused',
    answer(challenge, {
      counter: COUNTER + 1,
      derivedKey: deriveKey(challenge.parameters, COUNTER + 1),
      time: TIME,
    })),

  check('forged-signature', 'A parameter was changed (cost lowered) and the signature kept.', 'refused',
    answer({ parameters: sortKeys({ ...challenge.parameters, cost: 1 }), signature: challenge.signature }, solution)),
  check('signed-with-other-key', 'The challenge was signed with a key the server does not hold.', 'refused',
    answer(resigned((p) => p, OTHER_KEY), solution)),
  check('missing-signature', 'The challenge carries no signature.', 'refused',
    answer({ parameters: challenge.parameters }, solution)),

  check('unknown-algorithm', 'Correctly signed, but with an algorithm the server does not accept.', 'refused',
    answer(resigned((p) => ({ ...p, algorithm: 'SHA-256' })), solution)),
  check('unknown-parameter', 'Correctly signed, but with a parameter the server never issues.', 'refused',
    answer(resigned((p) => ({ ...p, extra: 'x' })), solution)),
  check('missing-issued-at', 'Correctly signed, but without data.issuedAt.', 'refused',
    answer(resigned((p) => ({ ...p, data: undefined })), solution)),

  check('counter-too-large', 'The counter does not fit in 32 bits.', 'refused',
    answer(challenge, { ...solution, counter: 4294967296 })),
  check('counter-negative', 'The counter is negative.', 'refused', answer(challenge, { ...solution, counter: -1 })),
  check('counter-fraction', 'The counter is not an integer.', 'refused',
    answer(challenge, { ...solution, counter: COUNTER + 0.5 })),
  check('counter-exponent', 'The counter is written with an exponent: integers are plain digits.', 'refused',
    answerOfJsonText(JSON.stringify({ challenge, solution }).replace(`"counter":${COUNTER}`, '"counter":7.321e3'))),
  check('derived-key-uppercase', 'Hex is lowercase.', 'refused',
    answer(challenge, { ...solution, derivedKey: derivedKey.toUpperCase() })),

  check('empty', 'The field is empty.', 'refused', ''),
  check('not-base64', 'The field is not base64.', 'refused', '%%% not base64 %%%'),
  check('not-json', 'The field is base64 but not JSON.', 'refused', answerOfJsonText('not json')),
  check('json-array', 'The JSON is not an object.', 'refused', answerOfJsonText('[]')),
  check('test-mode', 'The widget\'s test-mode answer, with no challenge or solution.', 'refused',
    answerOfJsonText(JSON.stringify({ challenge: null, solution: null, test: true }))),
  check('duplicate-member', 'The counter appears twice, the right one last: refused, whichever a parser would keep.',
    'refused', answerOfJsonText(JSON.stringify({ challenge, solution })
      .replace(`"counter":${COUNTER}`, `"counter":0,"counter":${COUNTER}`))),
];

// --- write -------------------------------------------------------------------------------------------------------

mkdirSync(OUT, { recursive: true });
for (const file of readdirSync(OUT)) if (file.endsWith('.json')) rmSync(join(OUT, file));
for (const { name, case: c } of cases) writeFileSync(join(OUT, `${name}.json`), `${JSON.stringify(c, null, 2)}\n`);
console.log(`wrote ${cases.length} cases to ${OUT}`);
