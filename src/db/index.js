const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { transact } = require('./transaction');

const dbPath = process.env.EVALUATIONS_DB_PATH || path.join(__dirname, '..', '..', 'evaluations.db');
const db = new DatabaseSync(dbPath);

db.exec('PRAGMA journal_mode = WAL');

const runInTransaction = callback => transact(db, callback);

module.exports = {
    db,
    runInTransaction,
};
