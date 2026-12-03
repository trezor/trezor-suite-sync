import { assert, describe, expect, it } from 'vitest';

import { createAddLimitToPubkey } from './createAddLimitToPubkey.js';
import { createGetLimitsForPubkey } from './createGetLimitsForPubkey.js';
import { getOrThrowTest } from '../../../getOrThrowTest.js';
import { createTestDatabase } from '../../postgres/createTestDatabase.js';
import { PublicKey, Size } from '../limitStorage.js';

const PublicKeyAAA = getOrThrowTest(PublicKey.fromUnknown(`04${'aa'.repeat(64)}`));
const PublicKeyBBB = getOrThrowTest(PublicKey.fromUnknown(`04${'bb'.repeat(64)}`));
const PublicKeyABCDEFGH = getOrThrowTest(PublicKey.fromUnknown(`04${'abcdef01'.repeat(16)}`));

const size0 = getOrThrowTest(Size.fromUnknown(0));
const size30 = getOrThrowTest(Size.fromUnknown(30));
const size50 = getOrThrowTest(Size.fromUnknown(50));
const size80 = getOrThrowTest(Size.fromUnknown(80));
const size100 = getOrThrowTest(Size.fromUnknown(100));
const size200 = getOrThrowTest(Size.fromUnknown(200));
const maxTotalStorageSize = getOrThrowTest(Size.fromUnknown(1000));

describe(createAddLimitToPubkey.name, () => {
    it('adds limit to the pubkey', async () => {
        const db = await createTestDatabase();

        const addLimitToPubkey = createAddLimitToPubkey({ db });
        const result = await addLimitToPubkey({
            publicKey: PublicKeyABCDEFGH,
            size: size50,
            maxTotalStorageSize,
        });
        assert(result.ok);

        expect(result.value.totalStorageSize).toBe(50);
        expect(result.value.unspentStorageSize).toBe(50);
    });

    it('adds to existing limit for same pubkey', async () => {
        const db = await createTestDatabase();

        const addLimitToPubkey = createAddLimitToPubkey({ db });
        await addLimitToPubkey({ publicKey: PublicKeyABCDEFGH, size: size50, maxTotalStorageSize });

        const result = await addLimitToPubkey({
            publicKey: PublicKeyABCDEFGH,
            size: size30,
            maxTotalStorageSize,
        });
        assert(result.ok);

        expect(result.value.totalStorageSize).toBe(80);
        expect(result.value.unspentStorageSize).toBe(80);
    });

    it('handles zero size addition', async () => {
        const db = await createTestDatabase();

        const addLimitToPubkey = createAddLimitToPubkey({ db });
        const result = await addLimitToPubkey({
            publicKey: PublicKeyABCDEFGH,
            size: size0,
            maxTotalStorageSize,
        });
        assert(result.ok);

        expect(result.value.totalStorageSize).toBe(0);
        expect(result.value.unspentStorageSize).toBe(0);
    });

    it('handles different pubkeys independently', async () => {
        const db = await createTestDatabase();
        const addLimitToPubkey = createAddLimitToPubkey({ db });
        await addLimitToPubkey({ publicKey: PublicKeyAAA, size: size100, maxTotalStorageSize });

        const result = await addLimitToPubkey({
            publicKey: PublicKeyBBB,
            size: size200,
            maxTotalStorageSize,
        });
        assert(result.ok);

        expect(result.value.totalStorageSize).toBe(200);
        expect(result.value.unspentStorageSize).toBe(200);
    });

    it('rejects a new pubkey whose size exceeds the limit', async () => {
        const db = await createTestDatabase();
        const getLimitsForPubkey = createGetLimitsForPubkey({ db });
        const addLimitToPubkey = createAddLimitToPubkey({ db });

        const result = await addLimitToPubkey({
            publicKey: PublicKeyAAA,
            size: size100,
            maxTotalStorageSize: size50,
        });

        expect(result).toEqual({ ok: false, error: { type: 'StorageLimitExceeded' } });
        expect(await getLimitsForPubkey({ publicKey: PublicKeyAAA })).toEqual({
            ok: true,
            value: null,
        });
    });

    it('fills an existing pubkey up to the limit and rejects any more', async () => {
        const db = await createTestDatabase();
        const getLimitsForPubkey = createGetLimitsForPubkey({ db });
        const addLimitToPubkey = createAddLimitToPubkey({ db });
        await addLimitToPubkey({
            publicKey: PublicKeyAAA,
            size: size50,
            maxTotalStorageSize: size80,
        });

        const filled = await addLimitToPubkey({
            publicKey: PublicKeyAAA,
            size: size30,
            maxTotalStorageSize: size80,
        });
        const overflow = await addLimitToPubkey({
            publicKey: PublicKeyAAA,
            size: size30,
            maxTotalStorageSize: size80,
        });

        assert(filled.ok);
        expect(filled.value.totalStorageSize).toBe(80);
        expect(overflow).toEqual({ ok: false, error: { type: 'StorageLimitExceeded' } });
        expect(await getLimitsForPubkey({ publicKey: PublicKeyAAA })).toEqual({
            ok: true,
            value: { totalStorageSize: 80, unspentStorageSize: 80 },
        });
    });

    it('lets only one of concurrent additions fill the limit', async () => {
        const db = await createTestDatabase();
        const getLimitsForPubkey = createGetLimitsForPubkey({ db });
        const addLimitToPubkey = createAddLimitToPubkey({ db });

        const [first, second] = await Promise.all([
            addLimitToPubkey({
                publicKey: PublicKeyAAA,
                size: size50,
                maxTotalStorageSize: size80,
            }),
            addLimitToPubkey({
                publicKey: PublicKeyAAA,
                size: size50,
                maxTotalStorageSize: size80,
            }),
        ]);

        assert(first.ok);
        expect(second).toEqual({ ok: false, error: { type: 'StorageLimitExceeded' } });
        expect(await getLimitsForPubkey({ publicKey: PublicKeyAAA })).toEqual({
            ok: true,
            value: { totalStorageSize: 50, unspentStorageSize: 50 },
        });
    });
});
