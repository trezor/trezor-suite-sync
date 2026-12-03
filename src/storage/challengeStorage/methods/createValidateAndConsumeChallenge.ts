import { type Result, ok } from '@evolu/common';

import { CreateTimeDep } from '../../../CreateTime.js';
import { AppDatabaseDep } from '../../postgres/createPostgreSql.js';
import { DatabaseError, dbQuery } from '../../utils/dbQuery.js';
import { Challenge, SessionId } from '../createChallengeStorage.js';

export type ValidateAndConsumeChallengeDeps = AppDatabaseDep & CreateTimeDep;

export type ValidateAndConsumeChallengeParams = {
    sessionId: SessionId;
    challenge: Challenge;
};

export type ValidateAndConsumeChallenge = (
    params: ValidateAndConsumeChallengeParams,
) => Promise<Result<boolean, DatabaseError>>;

export type ValidateAndConsumeChallengeDep = {
    validateAndConsumeChallenge: ValidateAndConsumeChallenge;
};

const DEFAULT_EXPIRATION_SECONDS = 30;
const CHALLENGES_TABLE_NAME = 'challenges';

export const createValidateAndConsumeChallenge =
    (deps: ValidateAndConsumeChallengeDeps): ValidateAndConsumeChallenge =>
    async ({ sessionId, challenge }) => {
        const now = deps.createTime();
        const expirationThreshold = now - DEFAULT_EXPIRATION_SECONDS * 1000;

        // Checking and deleting in one statement lets only one of concurrent requests carrying
        // the same challenge delete the row, so a signed request cannot be replayed in parallel.
        const deleteResult = await dbQuery(() =>
            deps.db
                .deleteFrom(CHALLENGES_TABLE_NAME)
                .where('sessionId', '=', sessionId)
                .where('challenge', '=', challenge)
                .where('createdAt', '>', expirationThreshold)
                .returning('sessionId')
                .execute(),
        );

        if (!deleteResult.ok) {
            return deleteResult;
        }

        return ok(deleteResult.value.length === 1);
    };
