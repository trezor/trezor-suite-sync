import { assert, describe, expect, it, vi } from 'vitest';

import { createStorageRegisterHandler } from './createStorageRegisterHandler.js';
import { createStorageRegisterOperation } from './createStorageRegisterOperation.js';
import { storageRegisterRequestSchema } from './storageRegisterSchema.js';
import { CA_CERT_OPTIGA, DEVICE_CERT_OPTIGA } from '../../../../../test/mocks/certificates.js';
import { getOrThrowTest } from '../../../../getOrThrowTest.js';
import {
    Challenge,
    SessionId,
} from '../../../../storage/challengeStorage/createChallengeStorage.js';
import { createDeleteChallenge } from '../../../../storage/challengeStorage/methods/createDeleteChallenge.js';
import { createStoreChallenge } from '../../../../storage/challengeStorage/methods/createStoreChallenge.js';
import { createValidateAndConsumeChallenge } from '../../../../storage/challengeStorage/methods/createValidateAndConsumeChallenge.js';
import { Proof, PublicKey, Size } from '../../../../storage/limitStorage/limitStorage.js';
import { createAddLimitToPubkey } from '../../../../storage/limitStorage/methods/createAddLimitToPubkey.js';
import { createGetLimitsForPubkey } from '../../../../storage/limitStorage/methods/createGetLimitsForPubkey.js';
import { createTestDatabase } from '../../../../storage/postgres/createTestDatabase.js';
import { createFastifyServer } from '../../../createFastifyServer.js';

const { T2B1rootPubKeyOptiga } = vi.hoisted(() => ({
    T2B1rootPubKeyOptiga:
        '04626d58aca84f0fcb52ea63f0eb08de1067b8d406574a715d5e7928f4b67f113a00fb5c5918e74d2327311946c446b242c20fe7347482999bdc1e229b94e27d96',
    mockParseCertificate: vi.fn(),
}));

vi.mock('@trezor/device-authenticity', () => ({
    prepareDeviceAuthenticityData: vi.fn().mockReturnValue(Buffer.from('mock-signed-data')),
    verifyAuthenticityProof: vi.fn().mockResolvedValue({
        valid: true,
        caPubKey: 'test-ca-pubkey',
        rootPubKey: T2B1rootPubKeyOptiga,
    }),
    deviceAuthenticityBlacklistConfig: vi.fn().mockResolvedValue({
        version: 1,
        blacklistedCaPubKeys: [],
        debug: {
            blacklistedCaPubKeys: [],
        },
    }),
    deviceAuthenticityConfig: vi.fn().mockResolvedValue({
        version: 1,
        T2B1: { rootPubKeysOptiga: [T2B1rootPubKeyOptiga] },
        T3B1: { rootPubKeysOptiga: [] },
        T3T1: { rootPubKeysOptiga: [] },
        T3W1: {
            rootPubKeysOptiga: [],
            rootPubKeysTropic: ['cd318dc8405ae4f4144e3284dcb7b0cb0f0c2195c2ca14a0f6fccd9104e32a4b'],
        },
    }),
}));
const publicKey = getOrThrowTest(PublicKey.fromUnknown(`04${'12ab'.repeat(32)}`));
const size100 = getOrThrowTest(Size.fromUnknown(100));

const registrationSuccessCases = [
    {
        name: 'without rotationIndex',
        extraPayload: {},
    },
    {
        name: 'with rotationIndex',
        extraPayload: { rotationIndex: 42 },
    },
];

/**
 * This is composition root of the app for tests. This is a lot of code as this is a heavy
 * integration test.
 */
const createApp = async () => {
    const createTime = () => Date.now(); // Todo: freeze

    const db = await createTestDatabase();

    const deleteChallenge = createDeleteChallenge({ db });
    const getLimitsForPubkey = createGetLimitsForPubkey({ db });
    const validateAndConsumeChallenge = createValidateAndConsumeChallenge({
        db,
        createTime,
        deleteChallenge,
    });
    const storeChallenge = createStoreChallenge({ db, createTime });
    const addLimitToPubkey = createAddLimitToPubkey({ getLimitsForPubkey, db });
    const storageRegisterOperation = createStorageRegisterOperation({
        validateAndConsumeChallenge,
        getLimitsForPubkey,
        addLimitToPubkey,
    });

    const app = createFastifyServer({ updateHealth: () => {} });
    const storageRegisterHandler = createStorageRegisterHandler({
        storageRegisterOperation,
    });
    app.post('/storage/register', storageRegisterRequestSchema, storageRegisterHandler);

    return { app, storeChallenge };
};

describe(createStorageRegisterHandler.name, () => {
    it.each(registrationSuccessCases)(
        'successfully registers storage $name and returns 200 with correct response format',
        async ({ extraPayload }) => {
            const { app, storeChallenge } = await createApp();

            const sessionId = getOrThrowTest(SessionId.fromUnknown('session-123'));
            const challenge = getOrThrowTest(Challenge.fromUnknown('challenge-abc-123'));
            const storeResult = await storeChallenge({
                sessionId,
                challenge,
            });
            assert(storeResult.ok);

            const response = await app.inject({
                method: 'POST',
                url: '/storage/register',
                payload: {
                    publicKey: publicKey.toString(),
                    size: size100,
                    challenge: challenge.toString(),
                    sessionId: sessionId.toString(),
                    proof: getOrThrowTest(Proof.fromUnknown('any-signature-hex')).toString(),
                    certificateChain: {
                        deviceCert: DEVICE_CERT_OPTIGA,
                        caCert: CA_CERT_OPTIGA,
                    },
                    deviceModel: 'T2B1',
                    ...extraPayload,
                },
            });

            expect(response.statusCode).toBe(200);
            const body = JSON.parse(response.body);
            expect(body).toHaveProperty('totalStorageSize');
            expect(body).toHaveProperty('unspentStorageSize');
            expect(body.totalStorageSize).toBe(size100);
            expect(body.unspentStorageSize).toBe(size100);
        },
    );

    it('returns 400 when schema validation fails', async () => {
        const { app } = await createApp();

        const response = await app.inject({
            method: 'POST',
            url: '/storage/register',
            payload: {
                publicKey: publicKey.toString(),
            },
        });

        expect(response.statusCode).toBe(400);
    });

    // Each of these decodes to the same key bytes, so accepting them would give one device
    // a separate quota for every spelling of its key.
    it.each([
        { name: 'uppercase', spelling: publicKey.toUpperCase() },
        { name: 'trailing non-hex suffix', spelling: `${publicKey}zz` },
        { name: 'trailing odd nibble', spelling: `${publicKey}0` },
    ])('returns 400 for a $name spelling of the public key', async ({ spelling }) => {
        const { app, storeChallenge } = await createApp();

        const sessionId = getOrThrowTest(SessionId.fromUnknown('session-123'));
        const challenge = getOrThrowTest(Challenge.fromUnknown('challenge-abc-123'));
        const storeResult = await storeChallenge({ sessionId, challenge });
        assert(storeResult.ok);

        const response = await app.inject({
            method: 'POST',
            url: '/storage/register',
            payload: {
                publicKey: spelling,
                size: size100,
                challenge: challenge.toString(),
                sessionId: sessionId.toString(),
                proof: getOrThrowTest(Proof.fromUnknown('any-signature-hex')).toString(),
                certificateChain: {
                    deviceCert: DEVICE_CERT_OPTIGA,
                    caCert: CA_CERT_OPTIGA,
                },
                deviceModel: 'T2B1',
            },
        });

        expect(response.statusCode).toBe(400);
        // The body names only the failing field, never the key that was sent.
        expect(response.json()).toEqual({
            error: 'Error',
            message: JSON.stringify({
                type: 'Object',
                reason: { kind: 'Properties', errors: { publicKey: { type: 'PublicKey' } } },
            }),
        });
    });

    it('returns 400 when rotationIndex does not fit uint32', async () => {
        const { app } = await createApp();

        const response = await app.inject({
            method: 'POST',
            url: '/storage/register',
            payload: {
                publicKey: publicKey.toString(),
                size: size100,
                challenge: 'challenge-abc-123',
                sessionId: 'session-123',
                proof: getOrThrowTest(Proof.fromUnknown('any-signature-hex')).toString(),
                certificateChain: {
                    deviceCert: DEVICE_CERT_OPTIGA,
                    caCert: CA_CERT_OPTIGA,
                },
                deviceModel: 'T2B1',
                rotationIndex: 0x100000000,
            },
        });

        expect(response.statusCode).toBe(400);
    });
});
