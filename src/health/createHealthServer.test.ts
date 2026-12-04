import { describe, expect, it } from 'vitest';

import { getHealthStatusCode } from './createHealthServer.js';

describe(getHealthStatusCode.name, () => {
    it.each([
        { quotaManager: 'ok', expected: 200 },
        { quotaManager: 'pending', expected: 503 },
        { quotaManager: 'error', expected: 503 },
        { quotaManager: 'exiting', expected: 503 },
    ] as const)(
        'answers $expected when the quota manager is $quotaManager',
        ({ quotaManager, expected }) => {
            expect(getHealthStatusCode({ relay: 'pending', quotaManager }, ['quotaManager'])).toBe(
                expected,
            );
        },
    );

    it('answers 503 when one of several monitored services is not ok', () => {
        expect(
            getHealthStatusCode({ relay: 'ok', quotaManager: 'error' }, ['relay', 'quotaManager']),
        ).toBe(503);
    });
});
