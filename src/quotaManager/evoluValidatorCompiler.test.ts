import { NonNegativeInt, String, object } from '@evolu/common';
import { describe, expect, it } from 'vitest';

import { evoluValidatorCompiler } from './evoluValidatorCompiler.js';

const validate = (data: unknown) => {
    const validator = evoluValidatorCompiler({
        schema: { evoluSchema: object({ sessionId: String, size: NonNegativeInt }) },
        method: 'POST',
        url: '/test',
    });

    return validator(data) as { error?: Error; value?: unknown };
};

describe('evoluValidatorCompiler', () => {
    it.each([
        {
            body: { sessionId: 1234567, size: 1 },
            echoed: '1234567',
            errors: { sessionId: { type: 'TypeOf', expected: 'String' } },
        },
        {
            body: { sessionId: 's', size: -42 },
            echoed: '-42',
            errors: { size: { type: 'NonNegative' } },
        },
    ])('names the failing field without echoing $echoed', ({ body, echoed, errors }) => {
        const { error } = validate(body);

        expect(error?.message).not.toContain(echoed);
        expect(JSON.parse(error?.message ?? '')).toEqual({
            type: 'Object',
            reason: { kind: 'Properties', errors },
        });
    });

    it('does not echo a body that is not an object', () => {
        const { error } = validate('secret-body');

        expect(JSON.parse(error?.message ?? '')).toEqual({
            type: 'Object',
            reason: { kind: 'NotObject' },
        });
    });

    it('passes valid input through', () => {
        expect(validate({ sessionId: 's', size: 1 })).toEqual({
            value: { sessionId: 's', size: 1 },
        });
    });
});
