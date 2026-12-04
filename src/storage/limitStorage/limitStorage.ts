import { NonNegativeInt, Number, String, type TypeError, brand, err, ok } from '@evolu/common';

import { AppDatabaseDep } from '../postgres/createPostgreSql.js';
import { AddLimitToPubkeyDep, createAddLimitToPubkey } from './methods/createAddLimitToPubkey.js';
import {
    AssignSpaceToOwnerDep,
    createAssignSpaceToOwner,
} from './methods/createAssignSpaceToOwner.js';
import {
    GetLimitsForOwnerDep,
    createGetLimitsForOwner,
} from './methods/createGetLimitsForOwner.js';
import {
    GetLimitsForPubkeyDep,
    createGetLimitsForPubkey,
} from './methods/createGetLimitsForPubkey.js';
import {
    TransferSpaceFromDeviceToOwnerDep,
    createTransferSpaceFromDeviceToOwner,
} from './methods/createTransferSpaceFromDeviceToOwner.js';

// Carries no value: the error is sent back in the response, and the key identifies a device.
export type PublicKeyError = TypeError<'PublicKey'>;

// Node's hex decoding ignores letter case and stops at the first non-hex character, so many
// strings decode to the same key. Only one spelling may pass, otherwise every other spelling
// would get its own row and its own MAX_DEVICE_SIZE_QUOTA.
const canonicalUncompressedP256PublicKeyHex = /^04[0-9a-f]{128}$/;

/**
 * Uniquely identifying a Trezor device
 *
 * It is generated from a private key given by Trezor to Suite
 * (in firmware this is called the `delegated_identity_key`)
 *
 * - independent of passphrase
 * - constant over device wipe
 * - lowercase hex of the uncompressed P-256 public key
 */
export const PublicKey = brand(
    'PublicKey',
    String,
    value =>
        canonicalUncompressedP256PublicKeyHex.test(value)
            ? ok()
            : err<PublicKeyError>({ type: 'PublicKey' }),
    () => 'PublicKey must be the lowercase hex of an uncompressed P-256 public key.',
);
export type PublicKey = typeof PublicKey.Output;

export interface SizeError extends TypeError<'Size'> {
    readonly value: number;
}

// The size columns are Postgres `integer`, and the signed proofs encode the size as uint32.
const maxSize = 2_147_483_647;

/**
 * Size of the storage limits in bytes.
 */
export const Size = brand(
    'Size',
    NonNegativeInt,
    value => (value <= maxSize ? ok() : err<SizeError>({ type: 'Size', value })),
    () => `Size must be at most ${maxSize} bytes.`,
);
export type Size = typeof Size.Output;

/**
 * Timestamp in milliseconds
 */
export const Timestamp = brand('Timestamp', Number);
export type Timestamp = typeof Timestamp.Output;

/**
 * Proof is the signature of PublicKey|OwnerId|Size|Challenge
 * signed by a private key corresponding to the PublicKey.
 */
export const Proof = brand('Proof', String);
export type Proof = typeof Proof.Output;

export interface RotationIndexError extends TypeError<'RotationIndex'> {
    readonly value: number;
}

/**
 * Rotation index of the delegated identity key used for V2 registration proofs.
 */
export const RotationIndex = brand(
    'RotationIndex',
    NonNegativeInt,
    value =>
        value <= 0xffffffff ? ok() : err<RotationIndexError>({ type: 'RotationIndex', value }),
    () => 'RotationIndex must be an unsigned 32-bit integer.',
);
export type RotationIndex = typeof RotationIndex.Output;

type CreateLimitStorageDeps = AppDatabaseDep;

export type LimitStorage = AddLimitToPubkeyDep &
    GetLimitsForPubkeyDep &
    GetLimitsForOwnerDep &
    TransferSpaceFromDeviceToOwnerDep &
    AssignSpaceToOwnerDep;

export type LimitStorageDep = { limitStorage: LimitStorage };

export const createLimitStorage = ({ db }: CreateLimitStorageDeps): LimitStorage => {
    const getLimitsForPubkey = createGetLimitsForPubkey({ db });
    const addLimitToPubkey = createAddLimitToPubkey({ db, getLimitsForPubkey });
    const getLimitsForOwner = createGetLimitsForOwner({ db });
    const transferSpaceFromDeviceToOwner = createTransferSpaceFromDeviceToOwner({
        db,
        getLimitsForPubkey,
        getLimitsForOwner,
    });
    const assignSpaceToOwner = createAssignSpaceToOwner({
        db,
        getLimitsForPubkey,
        getLimitsForOwner,
    });

    return {
        addLimitToPubkey,
        getLimitsForPubkey,
        getLimitsForOwner,
        transferSpaceFromDeviceToOwner,
        assignSpaceToOwner,
    };
};
