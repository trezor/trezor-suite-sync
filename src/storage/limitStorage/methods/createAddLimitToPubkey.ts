import { type Result, err, ok } from '@evolu/common';

import { type GetLimitsForPubkeyResponse } from './createGetLimitsForPubkey.js';
import { type StorageLimitExceeded, storageLimitExceededErr } from '../../../errors.js';
import { AppDatabaseDep } from '../../postgres/createPostgreSql.js';
import { DatabaseError, dbQuery } from '../../utils/dbQuery.js';
import { type PublicKey, type Size } from '../limitStorage.js';

export type AddLimitToPubkeyDeps = AppDatabaseDep;

export type AddLimitToPubkeyParams = {
    publicKey: PublicKey;
    size: Size; // size to add to the limit
    maxTotalStorageSize: Size; // the pubkey's total may not exceed this after the addition
};

export type AddLimitToPubkey = (
    params: AddLimitToPubkeyParams,
) => Promise<Result<GetLimitsForPubkeyResponse, DatabaseError | StorageLimitExceeded>>;

export type AddLimitToPubkeyDep = { addLimitToPubkey: AddLimitToPubkey };

export const createAddLimitToPubkey =
    (deps: AddLimitToPubkeyDeps): AddLimitToPubkey =>
    async ({ publicKey, size, maxTotalStorageSize }) => {
        // The upsert's WHERE guards only the update of an existing row, so the insert of a new
        // pubkey is guarded here.
        if (size > maxTotalStorageSize) {
            return err(storageLimitExceededErr());
        }

        // The update is guarded by the upsert itself, so concurrent registrations of the same
        // pubkey cannot each pass a separate read and together exceed the limit.
        const resultUpsert = await dbQuery(() =>
            deps.db
                .insertInto('pubkey_storage_limits')
                .values({
                    publicKey,
                    totalStorageSize: size,
                    unspentStorageSize: size,
                })
                .onConflict(oc =>
                    oc
                        .column('publicKey')
                        .doUpdateSet({
                            totalStorageSize: eb =>
                                eb('pubkey_storage_limits.totalStorageSize', '+', size),
                            unspentStorageSize: eb =>
                                eb('pubkey_storage_limits.unspentStorageSize', '+', size),
                        })
                        .where(eb =>
                            eb(
                                eb('pubkey_storage_limits.totalStorageSize', '+', size),
                                '<=',
                                maxTotalStorageSize,
                            ),
                        ),
                )
                .returning(['totalStorageSize', 'unspentStorageSize'])
                .executeTakeFirst(),
        );

        if (!resultUpsert.ok) {
            return resultUpsert;
        }

        if (resultUpsert.value === undefined) {
            return err(storageLimitExceededErr());
        }

        return ok(resultUpsert.value);
    };
