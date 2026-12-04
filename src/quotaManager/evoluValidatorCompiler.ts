import type { AnyType } from '@evolu/common';
import type { FastifySchemaCompiler } from 'fastify';

type SchemaWithEvolu = {
    evoluSchema?: AnyType;
};

/**
 * Explicit shape of a route's request schema. Evolu object Types reference internal
 * types that TypeScript cannot name in declaration output, so the shape must be declared.
 */
export type EvoluRequestSchema<T extends AnyType> = {
    readonly schema: {
        readonly body: {
            readonly evoluSchema: T;
        };
    };
};

/**
 * Evolu errors carry the rejected input as `value`, and the error is sent back in the 400 response
 * and may be logged. Only the structure is kept, so what failed is reported without echoing input
 * such as device keys or session IDs.
 */
export const withoutValues = (error: unknown): unknown => {
    if (Array.isArray(error)) {
        return error.map(withoutValues);
    }

    if (error !== null && typeof error === 'object') {
        return Object.fromEntries(
            Object.entries(error)
                .filter(([key]) => key !== 'value')
                .map(([key, nested]) => [key, withoutValues(nested)]),
        );
    }

    return error;
};

export const evoluValidatorCompiler: FastifySchemaCompiler<SchemaWithEvolu> = ({ schema }) => {
    if (schema && typeof schema === 'object' && 'evoluSchema' in schema) {
        const { evoluSchema } = schema;

        // fallback for no evolu schema
        if (!evoluSchema) {
            return (data: unknown) => ({ value: data });
        }

        return (data: unknown) => {
            const result = evoluSchema.fromUnknown(data);

            if (!result.ok) {
                return {
                    error: new Error(JSON.stringify(withoutValues(result.error))),
                };
            }

            return { value: result.value };
        };
    }

    return (data: unknown) => ({ value: data });
};
