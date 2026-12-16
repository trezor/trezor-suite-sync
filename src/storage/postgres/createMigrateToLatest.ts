import { promises as fs } from 'fs';
import { FileMigrationProvider, type MigrationProvider, Migrator } from 'kysely/migration';
import * as path from 'path';
import { fileURLToPath } from 'url';

import { AppDatabaseDep } from './createPostgreSql.js';
import { exhaustive } from '../../exhaustive.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const createFileMigrationProvider = (): MigrationProvider =>
    new FileMigrationProvider({
        fs,
        path,
        migrationFolder: path.join(__dirname, '/migrations'), // This needs to be an absolute path.
    });

type MigratorDeps = AppDatabaseDep & { migrationProvider: MigrationProvider };

/**
 * Rejects when a migration fails, so the service does not start on a partially migrated schema.
 */
export type MigrateToLatest = () => Promise<void>;

export type MigrateToLatestDep = { migrateToLatest: MigrateToLatest };

export const createMigrateToLatest =
    (deps: MigratorDeps): MigrateToLatest =>
    async () => {
        const migrator = new Migrator({ db: deps.db, provider: deps.migrationProvider });

        const { error, results } = await migrator.migrateToLatest();

        for (const it of results ?? []) {
            switch (it.status) {
                case 'Success':
                    // eslint-disable-next-line no-console
                    console.log(`migration "${it.migrationName}" was executed successfully`);
                    break;
                case 'Error':
                    console.error(`failed to execute migration "${it.migrationName}"`);
                    break;
                case 'NotExecuted':
                    // eslint-disable-next-line no-console
                    console.log(`migration "${it.migrationName}" was NOT executed`);
                    break;
                default:
                    exhaustive(it.status);
            }
        }

        if (error) {
            console.error('failed to migrate');
            throw error;
        }
    };
