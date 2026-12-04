import fastify from 'fastify';

type HealthStatus = 'ok' | 'error' | 'pending' | 'exiting';

type HealthState = {
    relay: HealthStatus;
    quotaManager: HealthStatus;
};

type HealthService = keyof HealthState;

type CreateHealthServerParams = {
    /** Services this process runs; the others stay `pending` and do not affect the status code. */
    monitoredServices: ReadonlyArray<HealthService>;
};

/**
 * Kubernetes probes read only the status code, so anything but every monitored service being
 * `ok` has to answer with an error code to take the pod out of rotation or restart it.
 */
export const getHealthStatusCode = (
    healthState: HealthState,
    monitoredServices: ReadonlyArray<HealthService>,
): 200 | 503 => (monitoredServices.every(service => healthState[service] === 'ok') ? 200 : 503);

type HealthServerParams = {
    port: number;
};

export type HealthServer = {
    start: (params: HealthServerParams) => Promise<AsyncDisposable>;
    updateHealth: (updates: Partial<HealthState>) => void;
};

export type HealthServerDep = { healthServer: HealthServer };
export type UpdateHealthDep = { updateHealth: HealthServer['updateHealth'] };

export const createHealthServer = ({
    monitoredServices,
}: CreateHealthServerParams): HealthServer => {
    const healthState: HealthState = {
        relay: 'pending',
        quotaManager: 'pending',
    };

    const updateHealth = (updates: Partial<HealthState>) => {
        Object.assign(healthState, updates);
    };

    const start = async ({ port }: HealthServerParams): Promise<AsyncDisposable> => {
        const server = fastify();

        server.get('/', (_request, reply) =>
            reply.code(getHealthStatusCode(healthState, monitoredServices)).send(healthState),
        );

        const address = await server.listen({ port, host: '0.0.0.0' });
        // eslint-disable-next-line no-console
        console.log(`Health server listening at ${address}`);

        return {
            [Symbol.asyncDispose]: async () => {
                // eslint-disable-next-line no-console
                console.log('Health server is shutting down ...');
                await server.close();
            },
        };
    };

    return { start, updateHealth };
};
