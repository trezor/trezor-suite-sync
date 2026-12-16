import { type OwnerId, type Port, type Task, waitForAbort } from '@evolu/common';
import { type RelayDeps, createRelay } from '@evolu/nodejs';

import { UpdateHealthDep } from '../health/createHealthServer.js';
import { GetLimitsForOwnerDep } from '../storage/limitStorage/methods/createGetLimitsForOwner.js';

export type EvoluRelayDeps = GetLimitsForOwnerDep & UpdateHealthDep;

export type EvoluRelayParams = {
    port: Port;
};

/**
 * Runs the relay until its Run is aborted, reporting the relay state to the health server.
 */
export type EvoluRelay = (params: EvoluRelayParams) => Task<never, never, RelayDeps>;

export type EvoluRelayDep = { evoluRelay: EvoluRelay };

/**
 * Decides which owners may use the relay and how much they may store, from the limits the quota
 * manager granted.
 */
export const createOwnerAccess = (deps: GetLimitsForOwnerDep) => ({
    /**
     * Owner is allowed to access the relay if they have a positive storage limit. A zero limit
     * stores nothing, and allowing it would let anyone with a device create owners that cost no
     * quota and still open connections and write keys on the relay.
     */
    async isOwnerAllowed(ownerId: OwnerId): Promise<boolean> {
        const result = await deps.getLimitsForOwner({ ownerId });

        return result.ok && result.value !== null && result.value > 0;
    },

    /**
     * Owner is allowed to write if his usedBytes + requiredBytes <= storage limit.
     * NOTE: Required bytes are not only required bytes for upload, but also the already used storage.
     */
    async isOwnerWithinQuota(ownerId: OwnerId, requiredBytes: number): Promise<boolean> {
        const result = await deps.getLimitsForOwner({ ownerId });

        return result.ok && result.value !== null && result.value >= requiredBytes;
    },
});

export const createEvoluRelay =
    (deps: EvoluRelayDeps): EvoluRelay =>
    ({ port }) =>
    async run => {
        await using _relay = await run.ok(
            createRelay({
                port,

                ...createOwnerAccess(deps),
            }),
        );

        deps.updateHealth({ relay: 'ok' });

        // Disposed before the relay, so health reports exiting while connections drain.
        using _reportExiting = {
            [Symbol.dispose]: () => deps.updateHealth({ relay: 'exiting' }),
        };

        return await run(waitForAbort);
    };
