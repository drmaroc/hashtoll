/*
 * Copyright 2026 Dr Maroc
 * SPDX-License-Identifier: Apache-2.0
 */
package com.drmaroc.hashtoll;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * Checks answers and marks the accepted ones used; section 3 of {@code protocol/README.md}.
 *
 * <p>Create one per application, with the same key as {@link Challenges}, and call {@link #check(String)} with the
 * answer field of each protected request, before doing any of the request's work:
 *
 * <pre>{@code
 * Clock clock = Clock.systemUTC();
 * Answers answers = new Answers(key, Settings.DEFAULTS, clock, new InMemoryUsedAnswers(clock));
 * if (!answers.check(request.getParameter("hashtoll")).accepted()) {
 *     // refuse, the same way whatever the reason
 * }
 * }</pre>
 *
 * <p><b>The checks, in order.</b> Each runs only if the previous ones passed:
 * <ol>
 *   <li>shape: the field is base64 of UTF-8 JSON with exactly the protocol's members, types and forms;</li>
 *   <li>algorithm: {@value Challenge#ALGORITHM} with a 32-byte key;</li>
 *   <li>signature: signed with this server's key (or the previous one), compared in constant time;</li>
 *   <li>expiry: the challenge has not expired;</li>
 *   <li>minimum time: enough time has passed since issue;</li>
 *   <li>work: the derived key is right for the counter and starts with the key prefix, compared in constant time;</li>
 *   <li>reuse: the challenge was not used before; it is marked used in the same atomic step.</li>
 * </ol>
 * The signature comes before the costly key derivation, so an answer the server did not sign costs it one HMAC.
 *
 * <p><b>One refusal.</b> {@link #check(String)} tells which check failed, for tests and metrics. Answer every refusal
 * in the same way, and never put the reason, the field or anything from it in a response or a log line.
 *
 * <p><b>Changing the key.</b> Construct with the new key and the old one as {@code previousKey}, and keep the old one
 * until every challenge it signed has expired, one {@linkplain Settings#expiry() expiry} after the switch. Issue
 * with the new key from the same moment.
 *
 * <p>Thread-safe.
 */
public final class Answers {

    /**
     * Fields longer than this, in characters, are refused without being decoded. A real answer is under 1 000
     * characters; the margin leaves room for longer values without letting a client make the server parse megabytes.
     */
    public static final int MAX_FIELD_LENGTH = 4_096;

    /** JavaScript's largest exact integer, {@code 2^53 - 1}: the widget cannot write a larger time exactly. */
    private static final long MAX_SAFE_INTEGER = 9_007_199_254_740_991L;
    private static final int SIGNATURE_HEX = 64;
    private static final int RANDOM_HEX = 32;
    private static final int KEY_PREFIX_HEX = 32;
    private static final int DERIVED_KEY_HEX = 64;

    private static final Set<String> ANSWER_MEMBERS = Set.of("challenge", "solution");
    private static final Set<String> CHALLENGE_MEMBERS = Set.of("parameters", "signature");
    private static final Set<String> PARAMETER_MEMBERS =
            Set.of("algorithm", "cost", "data", "expiresAt", "keyLength", "keyPrefix", "nonce", "salt");
    private static final Set<String> DATA_MEMBERS = Set.of("issuedAt");
    private static final Set<String> SOLUTION_MEMBERS = Set.of("counter", "derivedKey");
    private static final Set<String> SOLUTION_MEMBERS_WITH_TIME = Set.of("counter", "derivedKey", "time");

    private final SigningKey key;
    private final SigningKey previousKey;
    private final Settings settings;
    private final Clock clock;
    private final UsedAnswers used;

    /**
     * Creates a checker that accepts challenges signed with one key.
     *
     * @param key      the key {@link Challenges} signs with
     * @param settings the settings; only the {@linkplain Settings#minimumTime() minimum time} is read here, the rest
     *                 travels signed in each challenge
     * @param clock    the clock for the expiry and minimum-time checks; inject a fixed one in tests
     * @param used     where used challenges are remembered; shared by every instance that checks answers
     * @throws NullPointerException if an argument is {@code null}
     */
    public Answers(SigningKey key, Settings settings, Clock clock, UsedAnswers used) {
        this(key, null, settings, clock, used);
    }

    /**
     * Creates a checker that also accepts challenges signed with a previous key, while the key is being changed.
     *
     * @param key         the key {@link Challenges} signs with now
     * @param previousKey the key being retired, or {@code null} for none: challenges it signed are still accepted,
     *                    so keep it until all of them have expired
     * @param settings    the settings; only the {@linkplain Settings#minimumTime() minimum time} is read here
     * @param clock       the clock for the expiry and minimum-time checks
     * @param used        where used challenges are remembered
     * @throws NullPointerException if an argument other than {@code previousKey} is {@code null}
     */
    public Answers(SigningKey key, SigningKey previousKey, Settings settings, Clock clock, UsedAnswers used) {
        this.key = Objects.requireNonNull(key, "key");
        this.previousKey = previousKey;
        this.settings = Objects.requireNonNull(settings, "settings");
        this.clock = Objects.requireNonNull(clock, "clock");
        this.used = Objects.requireNonNull(used, "used");
    }

    /**
     * Checks the answer a client sent, and marks its challenge used when every check passes.
     *
     * <p>Never throws for anything the client controls: a missing, oversized or malformed field is a refusal. Costs
     * at most one HMAC for an answer the server did not sign, and one key derivation for one it did.
     *
     * @param field the answer field as received, or {@code null} when the request has none
     * @return {@link Outcome#ACCEPTED}, or the refusal of the first check that failed; act on
     *         {@link Outcome#accepted()} only
     * @throws RuntimeException whatever {@link UsedAnswers#markUsed} throws when the store fails; the answer must
     *                          then be treated as refused
     */
    public Outcome check(String field) {
        Answer answer;
        try {
            answer = Answer.read(field);
        } catch (IllegalArgumentException e) {
            return Outcome.REFUSED_MALFORMED;
        }
        if (!Challenge.ALGORITHM.equals(answer.algorithm) || answer.keyLength != Challenge.KEY_LENGTH) {
            return Outcome.REFUSED_ALGORITHM;
        }
        String canonical = Challenge.canonicalParameters(answer.algorithm, answer.cost, answer.issuedAt,
                answer.expiresAt, answer.keyLength, answer.keyPrefix, answer.nonce, answer.salt);
        if (!signedByUs(canonical, answer.signature)) {
            return Outcome.REFUSED_SIGNATURE;
        }
        long now = clock.instant().getEpochSecond();
        if (now > answer.expiresAt) {
            return Outcome.REFUSED_EXPIRED;
        }
        if (now - answer.issuedAt < settings.minimumTime().toSeconds()) {
            return Outcome.REFUSED_TOO_FAST;
        }
        byte[] derived = Challenges.deriveKey(Hex.parse(answer.nonce), Hex.parse(answer.salt), answer.counter,
                (int) answer.cost);
        boolean keyMatches = MessageDigest.isEqual(derived, Hex.parse(answer.derivedKey));
        boolean prefixMatches = MessageDigest.isEqual(
                Arrays.copyOf(derived, Challenge.KEY_LENGTH / 2), Hex.parse(answer.keyPrefix));
        if (!(keyMatches & prefixMatches)) {
            return Outcome.REFUSED_WORK;
        }
        if (!used.markUsed(answer.signature, Instant.ofEpochSecond(answer.expiresAt))) {
            return Outcome.REFUSED_REUSED;
        }
        return Outcome.ACCEPTED;
    }

    /**
     * Tells whether the signature is this server's, for the current key or the previous one. Both comparisons always
     * run, in constant time, so the time taken does not tell which key matched.
     *
     * @param canonical the parameters in canonical form
     * @param signature the signature the answer carries, 64 lowercase hex characters
     * @return whether either key signed {@code canonical} with {@code signature}
     */
    private boolean signedByUs(String canonical, String signature) {
        byte[] given = signature.getBytes(StandardCharsets.US_ASCII);
        boolean current = MessageDigest.isEqual(given, key.sign(canonical).getBytes(StandardCharsets.US_ASCII));
        boolean previous = previousKey != null
                && MessageDigest.isEqual(given, previousKey.sign(canonical).getBytes(StandardCharsets.US_ASCII));
        return current | previous;
    }

    /**
     * An answer that passed check 1: every value has the type and form the protocol gives, so later checks can use
     * it without further validation (hex is lowercase and of the right length, integers are within range).
     */
    private record Answer(String algorithm, long cost, long issuedAt, long expiresAt, long keyLength,
            String keyPrefix, String nonce, String salt, String signature, long counter, String derivedKey) {

        /**
         * Decodes and shape-checks a field: base64 (standard alphabet, padded), then strict UTF-8, then JSON with
         * exactly the protocol's members.
         *
         * @param field the field as received
         * @return the answer's values
         * @throws IllegalArgumentException if anything about the field is not the protocol's shape
         */
        static Answer read(String field) {
            if (field == null || field.isEmpty() || field.length() > MAX_FIELD_LENGTH || field.length() % 4 != 0) {
                throw malformed();
            }
            byte[] bytes = Base64.getDecoder().decode(field); // throws IllegalArgumentException outside the alphabet
            String text;
            try {
                text = StandardCharsets.UTF_8.newDecoder()
                        .onMalformedInput(CodingErrorAction.REPORT)
                        .onUnmappableCharacter(CodingErrorAction.REPORT)
                        .decode(ByteBuffer.wrap(bytes))
                        .toString();
            } catch (CharacterCodingException e) {
                throw malformed();
            }

            Map<String, Object> answer = object(Json.parse(text), ANSWER_MEMBERS);
            Map<String, Object> challenge = object(answer.get("challenge"), CHALLENGE_MEMBERS);
            Map<String, Object> parameters = object(challenge.get("parameters"), PARAMETER_MEMBERS);
            Map<String, Object> data = object(parameters.get("data"), DATA_MEMBERS);
            Map<String, Object> solution = object(answer.get("solution"),
                    answer.get("solution") instanceof Map<?, ?> s && s.containsKey("time")
                            ? SOLUTION_MEMBERS_WITH_TIME
                            : SOLUTION_MEMBERS);
            if (solution.containsKey("time") && !(solution.get("time") instanceof Json.Number)) {
                throw malformed();
            }

            return new Answer(
                    string(parameters.get("algorithm")),
                    integer(parameters.get("cost"), 1, Integer.MAX_VALUE),
                    integer(data.get("issuedAt"), 1, MAX_SAFE_INTEGER),
                    integer(parameters.get("expiresAt"), 1, MAX_SAFE_INTEGER),
                    integer(parameters.get("keyLength"), -MAX_SAFE_INTEGER, MAX_SAFE_INTEGER),
                    hex(parameters.get("keyPrefix"), KEY_PREFIX_HEX),
                    hex(parameters.get("nonce"), RANDOM_HEX),
                    hex(parameters.get("salt"), RANDOM_HEX),
                    hex(challenge.get("signature"), SIGNATURE_HEX),
                    integer(solution.get("counter"), 0, Settings.MAX_COUNTER),
                    hex(solution.get("derivedKey"), DERIVED_KEY_HEX));
        }

        /** The value as an object with exactly {@code members}, or a refusal. */
        @SuppressWarnings("unchecked")
        private static Map<String, Object> object(Object value, Set<String> members) {
            if (!(value instanceof Map<?, ?> map) || !map.keySet().equals(members)) {
                throw malformed();
            }
            return (Map<String, Object>) map;
        }

        /** The value as a string, or a refusal. */
        private static String string(Object value) {
            if (!(value instanceof String s)) {
                throw malformed();
            }
            return s;
        }

        /** The value as {@code length} lowercase hex characters, or a refusal. */
        private static String hex(Object value, int length) {
            String s = string(value);
            if (!Hex.isLowerHex(s, length)) {
                throw malformed();
            }
            return s;
        }

        /**
         * The value as an integer written with plain digits (no fraction, no exponent) within {@code min..max}, or a
         * refusal. At most 17 characters are parsed, so no literal can overflow a {@code long}.
         */
        private static long integer(Object value, long min, long max) {
            if (!(value instanceof Json.Number number) || !number.isPlainInteger()
                    || number.literal().length() > 17) {
                throw malformed();
            }
            long n = Long.parseLong(number.literal());
            if (n < min || n > max) {
                throw malformed();
            }
            return n;
        }

        private static IllegalArgumentException malformed() {
            return new IllegalArgumentException("malformed answer");
        }
    }
}
