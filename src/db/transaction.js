function transact(db, callback) {
  const nested = db.isTransaction;
  db.exec(nested ? 'SAVEPOINT service_transaction' : 'BEGIN');
  try {
    const result = callback();
    db.exec(nested ? 'RELEASE service_transaction' : 'COMMIT');
    return result;
  } catch (error) {
    try { db.exec(nested ? 'ROLLBACK TO service_transaction; RELEASE service_transaction' : 'ROLLBACK'); } catch {}
    throw error;
  }
}

module.exports = { transact };
