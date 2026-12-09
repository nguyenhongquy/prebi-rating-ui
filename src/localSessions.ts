import { isDemoBuild } from './demoMode'

type Entry<T> = { key: string; value: T }
let database: Promise<IDBDatabase> | undefined

function openDatabase(): Promise<IDBDatabase> {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open(isDemoBuild ? 'prebi-demo-v0.1-local-sessions' : 'prebi-local-sessions', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('sessions', { keyPath: 'key' })
    request.onsuccess = () => {
      const connection = request.result
      connection.onversionchange = () => { connection.close(); database = undefined }
      resolve(connection)
    }

    request.onerror = () => { database = undefined; reject(request.error) }
    request.onblocked = () => { database = undefined; reject(new Error('Schließen Sie andere PReBi-Fenster, um den lokalen Speicher zu öffnen.')) }
  })
  return database
}

export async function readSession<T>(key: string): Promise<T | undefined> {
  const connection = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction('sessions', 'readonly')
    const request = transaction.objectStore('sessions').get(key)
    transaction.oncomplete = () => resolve((request.result as Entry<T> | undefined)?.value)
    transaction.onabort = () => reject(transaction.error)
    transaction.onerror = () => reject(transaction.error)
  })
}

export async function writeSession(key: string, value: unknown): Promise<void> {
  const connection = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction('sessions', 'readwrite')
    transaction.objectStore('sessions').put({ key, value })
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    transaction.onerror = () => reject(transaction.error)
  })
}

export async function deleteSession(key: string): Promise<void> {
  const connection = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction('sessions', 'readwrite')
    transaction.objectStore('sessions').delete(key)
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    transaction.onerror = () => reject(transaction.error)
  })
}

export async function listSessions<T>(prefix: string): Promise<Array<Entry<T>>> {
  const connection = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction('sessions', 'readonly')
    const request = transaction.objectStore('sessions').getAll()
    transaction.oncomplete = () => resolve((request.result as Array<Entry<T>>).filter(entry => entry.key.startsWith(prefix)))
    transaction.onabort = () => reject(transaction.error)
    transaction.onerror = () => reject(transaction.error)
  })
}

export async function replaceSessions(prefix: string, entries: Array<Entry<unknown>>): Promise<void> {
  if (entries.some(entry => !entry.key.startsWith(prefix))) throw new Error('Die Wiederherstellung enthält einen fremden Speicherbereich.')
  const connection = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction('sessions', 'readwrite')
    const store = transaction.objectStore('sessions')
    let failure: unknown
    const request = store.getAllKeys()
    request.onsuccess = () => {
      try {
        for (const key of request.result) {
          if (typeof key === 'string' && key.startsWith(prefix)) store.delete(key)
        }
        for (const entry of entries) {
          store.put(entry)
        }
      } catch (error) {
        failure = error
        transaction.abort()
      }
    }
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Die lokale Wiederherstellung wurde abgebrochen.'))
    transaction.onerror = () => reject(failure ?? transaction.error ?? new Error('Die lokale Wiederherstellung ist fehlgeschlagen.'))
  })
}

export async function writeSessionsAtomically(entries: Array<Entry<unknown>>): Promise<void> {
  const connection = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction('sessions', 'readwrite')
    const store = transaction.objectStore('sessions')
    let failure: unknown
    try {
      for (const entry of entries) store.put(entry)
    } catch (error) {
      failure = error
      transaction.abort()
    }
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Die lokale Speicherung wurde abgebrochen.'))
    transaction.onerror = () => reject(failure ?? transaction.error ?? new Error('Die lokale Speicherung ist fehlgeschlagen.'))
  })
}
