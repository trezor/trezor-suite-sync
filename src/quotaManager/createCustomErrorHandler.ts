import { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

export const createCustomErrorHandler =
    () => (error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
        const statusCode = error.statusCode || 500;

        if (statusCode && statusCode >= 500) {
            // A failed request says nothing about whether the service can serve the next one, so it
            // does not touch the health state that the readiness and liveness probes read.
            console.error(error);
            reply
                .status(statusCode)
                .send({ error: 'Internal server error', message: 'An unexpected error occurred' });
        } else {
            reply.status(statusCode).send({
                error: error.name || 'Error',
                message: error.message,
                ...(error.validation && { validation: error.validation }), // Include validation errors
            });
        }
    };
