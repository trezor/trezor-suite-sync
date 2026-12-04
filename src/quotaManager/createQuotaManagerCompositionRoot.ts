import { randomBytes } from 'crypto';

import { GenerateRandomBytes } from './GenerateRandomBytes.js';
import { createFastifyServer } from './createFastifyServer.js';
import { QuotaManagerServerDep, createQuotaManagerServer } from './createQuotaManagerServer.js';
import { HealthServerDep, createHealthServer } from '../health/createHealthServer.js';
import { createChallengeStorage } from '../storage/challengeStorage/createChallengeStorage.js';
import { createLimitStorage } from '../storage/limitStorage/limitStorage.js';
import {
    MigrateToLatestDep,
    createFileMigrationProvider,
    createMigrateToLatest,
} from '../storage/postgres/createMigrateToLatest.js';
import { createPostgreSql } from '../storage/postgres/createPostgreSql.js';
import { challengeCreateRequestSchema } from './challenge/endpoints/create/challengeCreateSchema.js';
import { createChallengeCreateHandler } from './challenge/endpoints/create/createChallengeCreateHandler.js';
import { createChallengeCreateOperation } from './challenge/endpoints/create/createChallengeCreateOperation.js';
import { createStorageAddHandler } from './storage/endpoints/add/createStorageAddHandler.js';
import { createStorageAddOperation } from './storage/endpoints/add/createStorageAddOperation.js';
import { storageAddRequestSchema } from './storage/endpoints/add/storageAddSchema.js';
import { createStorageAskHandler } from './storage/endpoints/ask/createStorageAskHandler.js';
import { storageAskRequestSchema } from './storage/endpoints/ask/storageAskSchema.js';
import { createStorageDeleteHandler } from './storage/endpoints/delete/createStorageDeleteHandler.js';
import { createStorageRegisterHandler } from './storage/endpoints/register/createStorageRegisterHandler.js';
import { createStorageRegisterOperation } from './storage/endpoints/register/createStorageRegisterOperation.js';
import { storageRegisterRequestSchema } from './storage/endpoints/register/storageRegisterSchema.js';
import { createSyncPostHandler } from './sync/endpoints/post/createSyncPostHandler.js';
import { syncPostRequestSchema } from './sync/endpoints/post/syncPostSchema.js';

type QuotaManagerCompositionRoot = QuotaManagerServerDep & HealthServerDep & MigrateToLatestDep;

export const createQuotaManagerCompositionRoot = (): QuotaManagerCompositionRoot => {
    const createTime = () => Date.now();
    const generateRandomBytes: GenerateRandomBytes = (size: number) =>
        randomBytes(size).toString('hex');

    const healthServer = createHealthServer();

    const db = createPostgreSql();

    const migrateToLatest = createMigrateToLatest({
        db,
        migrationProvider: createFileMigrationProvider(),
    });

    const {
        getLimitsForOwner,
        getLimitsForPubkey,
        addLimitToPubkey,
        transferSpaceFromDeviceToOwner,
        assignSpaceToOwner,
    } = createLimitStorage({ db });

    const { validateAndConsumeChallenge, storeChallenge, cleanupExpiredChallenges } =
        createChallengeStorage({ db, createTime });

    const fastifyServer = createFastifyServer({ updateHealth: healthServer.updateHealth });

    const storageAddOperation = createStorageAddOperation({
        validateAndConsumeChallenge,
        assignSpaceToOwner,
    });
    const storageAddHandler = createStorageAddHandler({ storageAddOperation });
    fastifyServer.post('/storage/add', storageAddRequestSchema, storageAddHandler);

    const storageAskHandler = createStorageAskHandler({
        getLimitsForPubkey,
        getLimitsForOwner,
    });
    fastifyServer.post('/storage/ask', storageAskRequestSchema, storageAskHandler);

    const storageRegisterOperation = createStorageRegisterOperation({
        validateAndConsumeChallenge,
        getLimitsForPubkey,
        addLimitToPubkey,
    });
    const storageRegisterHandler = createStorageRegisterHandler({
        storageRegisterOperation,
    });
    fastifyServer.post('/storage/register', storageRegisterRequestSchema, storageRegisterHandler);

    const storageDeleteHandler = createStorageDeleteHandler({
        transferSpaceFromDeviceToOwner,
    });
    fastifyServer.post('/storage/delete', storageRegisterRequestSchema, storageDeleteHandler);

    const syncPostHandler = createSyncPostHandler();
    fastifyServer.post('/sync', syncPostRequestSchema, syncPostHandler);

    const challengeCreateOperation = createChallengeCreateOperation({
        storeChallenge,
        cleanupExpiredChallenges,
        generateRandomBytes,
    });
    const challengeCreateHandler = createChallengeCreateHandler({ challengeCreateOperation });
    fastifyServer.post('/challenge', challengeCreateRequestSchema, challengeCreateHandler);

    const quotaManagerServer = createQuotaManagerServer({
        fastifyServer,
        updateHealth: healthServer.updateHealth,
    });

    return {
        migrateToLatest,
        healthServer,
        quotaManagerServer,
    };
};
