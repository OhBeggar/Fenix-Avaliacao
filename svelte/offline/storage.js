let connection;

function database() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open('avali-audicao-offline', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('sessions');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch(error => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

export async function sessionData(key, edit) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('sessions', edit ? 'readwrite' : 'readonly');
    const store = transaction.objectStore('sessions');
    const request = store.get(key);
    let data;
    let failure;
    request.onsuccess = () => {
      try {
        data = request.result || null;
        if (!edit) return;
        data = edit(data);
        if (data) store.put(data, key);
        else store.delete(key);
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(data);
    transaction.onabort = () => reject(failure || transaction.error);
  });
}
