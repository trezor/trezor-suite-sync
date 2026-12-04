import Database from 'better-sqlite3';
import { type Kysely, SqliteDialect, sql } from 'kysely';
import type { Migration, MigrationProvider } from 'kysely/migration';
import { describe, expect, it, vi } from 'vitest';

import { createMigrateToLatest } from './createMigrateToLatest.js';
import { prepareDatabase } from './prepareDatabase.js';

const createDeps = (migrations: Record<string, Migration>) => {
    const db = prepareDatabase({ dialect: new SqliteDialect({ database: Database(':memory:') }) });
    const migrationProvider: MigrationProvider = {
        getMigrations: () => Promise.resolve(migrations),
    };

    return { db, migrationProvider };
};

const createTable =
    (name: string): Migration['up'] =>
    (db: Kysely<any>) =>
        db.schema.createTable(name).addColumn('id', 'integer').execute();

const listTables = async (db: Kysely<any>) => {
    const { rows } = await sql<{ name: string }>`
        select name from sqlite_master where type = 'table' and name like 't_%'
    `.execute(db);

    return rows.map(row => row.name);
};

describe(createMigrateToLatest.name, () => {
    it('applies every pending migration', async () => {
        const deps = createDeps({
            '001': { up: createTable('t_a') },
            '002': { up: createTable('t_b') },
        });

        await createMigrateToLatest(deps)();

        expect(await listTables(deps.db)).toEqual(['t_a', 't_b']);
    });

    it('rejects when a later migration fails, after the earlier one succeeded', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const failure = new Error('migration failed');
        const deps = createDeps({
            '001': { up: createTable('t_a') },
            '002': { up: () => Promise.reject(failure) },
        });

        await expect(createMigrateToLatest(deps)()).rejects.toBe(failure);
    });
});
