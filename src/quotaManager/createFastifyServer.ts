import fastify from 'fastify';

import { allowOriginMiddleware } from './allowOriginMiddleware.js';
import { banMiddleware } from './banMiddleware.js';
import { createCustomErrorHandler } from './createCustomErrorHandler.js';
import { evoluValidatorCompiler } from './evoluValidatorCompiler.js';
import { inputSanitizer } from './inputSanitizer.js';
import { ServerType } from './types.js';

export type FastifyServerDep = { fastifyServer: ServerType };

export const createFastifyServer = (): ServerType => {
    const fastifyServer = fastify();

    fastifyServer.addHook('onRequest', allowOriginMiddleware);
    fastifyServer.addHook('onRequest', banMiddleware);
    fastifyServer.addHook('preValidation', inputSanitizer);

    fastifyServer.setValidatorCompiler(evoluValidatorCompiler);
    fastifyServer.setErrorHandler(createCustomErrorHandler());

    return fastifyServer;
};
