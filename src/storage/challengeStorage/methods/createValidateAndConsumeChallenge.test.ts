import { assert, describe, expect, it } from 'vitest';

import { createStoreChallenge } from './createStoreChallenge.js';
import { createValidateAndConsumeChallenge } from './createValidateAndConsumeChallenge.js';
import { CreateTimeDep } from '../../../CreateTime.js';
import { getOrThrowTest } from '../../../getOrThrowTest.js';
import { createTestDatabase } from '../../postgres/createTestDatabase.js';
import { Challenge, SessionId } from '../createChallengeStorage.js';

const session123 = getOrThrowTest(SessionId.fromUnknown('session-123'));
const session456 = getOrThrowTest(SessionId.fromUnknown('session-456'));
const sessionNonExistent = getOrThrowTest(SessionId.fromUnknown('session-non-existent'));
const challengeABC = getOrThrowTest(Challenge.fromUnknown('challenge-abc'));
const challengeWrong = getOrThrowTest(Challenge.fromUnknown('challenge-wrong'));

const createTestServices = async (deps: Partial<CreateTimeDep> = {}) => {
    const db = await createTestDatabase();
    const createTime = deps.createTime ?? (() => 1000);
    const storeChallenge = createStoreChallenge({ db, createTime });
    const validateAndConsumeChallenge = createValidateAndConsumeChallenge({ db, createTime });

    return {
        db,
        storeChallenge,
        validateAndConsumeChallenge,
    };
};

describe(createValidateAndConsumeChallenge.name, () => {
    it('validates correct challenge', async () => {
        const { storeChallenge, validateAndConsumeChallenge } = await createTestServices();

        await storeChallenge({ sessionId: session123, challenge: challengeABC });

        const result = await validateAndConsumeChallenge({
            sessionId: session123,
            challenge: challengeABC,
        });
        assert(result.ok);
        expect(result.value).toBe(true);
    });

    it('returns false for non-existent sessionId', async () => {
        const { validateAndConsumeChallenge } = await createTestServices();

        const result = await validateAndConsumeChallenge({
            sessionId: sessionNonExistent,
            challenge: challengeABC,
        });
        assert(result.ok);
        expect(result.value).toBe(false);
    });

    it('returns false for wrong challenge and keeps the stored one', async () => {
        const { storeChallenge, validateAndConsumeChallenge } = await createTestServices();

        await storeChallenge({ sessionId: session123, challenge: challengeABC });

        const wrong = await validateAndConsumeChallenge({
            sessionId: session123,
            challenge: challengeWrong,
        });
        const correct = await validateAndConsumeChallenge({
            sessionId: session123,
            challenge: challengeABC,
        });

        expect(wrong).toEqual({ ok: true, value: false });
        expect(correct).toEqual({ ok: true, value: true });
    });

    it('returns false for a challenge stored for another session and keeps it', async () => {
        const { storeChallenge, validateAndConsumeChallenge } = await createTestServices();

        await storeChallenge({ sessionId: session123, challenge: challengeABC });

        const otherSession = await validateAndConsumeChallenge({
            sessionId: session456,
            challenge: challengeABC,
        });
        const ownSession = await validateAndConsumeChallenge({
            sessionId: session123,
            challenge: challengeABC,
        });

        expect(otherSession).toEqual({ ok: true, value: false });
        expect(ownSession).toEqual({ ok: true, value: true });
    });

    it("keeps another session's challenge valid after consuming one", async () => {
        const { storeChallenge, validateAndConsumeChallenge } = await createTestServices();

        await storeChallenge({ sessionId: session123, challenge: challengeABC });
        await storeChallenge({ sessionId: session456, challenge: challengeABC });

        const first = await validateAndConsumeChallenge({
            sessionId: session123,
            challenge: challengeABC,
        });
        const second = await validateAndConsumeChallenge({
            sessionId: session456,
            challenge: challengeABC,
        });

        expect(first).toEqual({ ok: true, value: true });
        expect(second).toEqual({ ok: true, value: true });
    });

    it('consumes challenge after validation', async () => {
        const { storeChallenge, validateAndConsumeChallenge } = await createTestServices();

        await storeChallenge({ sessionId: session123, challenge: challengeABC });

        const result1 = await validateAndConsumeChallenge({
            sessionId: session123,
            challenge: challengeABC,
        });
        assert(result1.ok);
        expect(result1.value).toBe(true);

        const result2 = await validateAndConsumeChallenge({
            sessionId: session123,
            challenge: challengeABC,
        });
        assert(result2.ok);
        expect(result2.value).toBe(false);
    });

    it('accepts a challenge only once when concurrent requests carry it', async () => {
        const { storeChallenge, validateAndConsumeChallenge } = await createTestServices();

        await storeChallenge({ sessionId: session123, challenge: challengeABC });

        const results = await Promise.all(
            Array.from({ length: 5 }, () =>
                validateAndConsumeChallenge({ sessionId: session123, challenge: challengeABC }),
            ),
        );

        expect(results.filter(result => result.ok && result.value)).toHaveLength(1);
    });

    it('returns false for expired challenge', async () => {
        let currentTime = 1000;
        const { storeChallenge, validateAndConsumeChallenge } = await createTestServices({
            createTime: () => currentTime,
        });

        await storeChallenge({ sessionId: session123, challenge: challengeABC });
        currentTime = 1000 + 31 * 1000;

        const result = await validateAndConsumeChallenge({
            sessionId: session123,
            challenge: challengeABC,
        });
        assert(result.ok);
        expect(result.value).toBe(false);
    });
});
