import { type ObjectType, String, type TypeError, brand, err, object, ok } from '@evolu/common';

import {
    Challenge,
    SessionId,
} from '../../../../storage/challengeStorage/createChallengeStorage.js';
import { Proof, PublicKey, Size } from '../../../../storage/limitStorage/limitStorage.js';
import { type EvoluRequestSchema } from '../../../evoluValidatorCompiler.js';

export interface AddedSizeError extends TypeError<'AddedSize'> {
    readonly value: number;
}

/**
 * Adding nothing would still create an owner with a zero limit, which costs the device no quota.
 */
const AddedSize = brand(
    'AddedSize',
    Size,
    value => (value > 0 ? ok() : err<AddedSizeError>({ type: 'AddedSize', value })),
    () => 'Size added to an owner must be positive.',
);

const storageAddProps = {
    publicKey: PublicKey,
    ownerId: String,
    size: AddedSize,
    challenge: Challenge,
    sessionId: SessionId,
    proof: Proof,
};

export const storageAddEvoluSchema: ObjectType<typeof storageAddProps> = object(storageAddProps);

export const storageAddRequestSchema: EvoluRequestSchema<typeof storageAddEvoluSchema> = {
    schema: {
        body: {
            evoluSchema: storageAddEvoluSchema,
        },
    },
};
