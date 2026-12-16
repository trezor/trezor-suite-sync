import { Kysely } from 'kysely';

/**
 * Every POST /challenge deletes the expired challenges by `createdAt`. Without an index that is a
 * scan of the whole table, so a flood of unauthenticated challenge requests made each request
 * slower in proportion to the requests of the last 30 seconds.
 */
export async function up(db: Kysely<any>): Promise<void> {
    await db.schema
        .createIndex('challenges_created_at_idx')
        .ifNotExists()
        .on('challenges')
        .column('createdAt')
        .execute();
}
