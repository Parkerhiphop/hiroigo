import type { LookupIndex } from "@/lib/lookup/index-payload";

const DATABASE = "hiroigo-card-lookup";
const STORE = "indexes";
const SIGN_OUT_KEY = "hiroigo-card-lookup-sign-out";
let generation = "";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function access<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = operation(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export function lookupStorageGeneration() {
  try {
    return localStorage.getItem(SIGN_OUT_KEY) ?? generation;
  } catch {
    return generation;
  }
}

export function readStoredLookup(userId: string): Promise<LookupIndex | undefined> {
  return access("readonly", (store) => store.get(userId));
}

export async function replaceStoredLookup(
  userId: string,
  index: LookupIndex,
  expectedGeneration = lookupStorageGeneration(),
) {
  if (expectedGeneration !== lookupStorageGeneration()) return;
  await access("readwrite", (store) =>
    expectedGeneration === lookupStorageGeneration()
      ? store.put(index, userId)
      : store.get(userId),
  );
}

export async function clearStoredLookups() {
  generation = crypto.randomUUID();
  try {
    localStorage.setItem(SIGN_OUT_KEY, generation);
  } catch {
    // IndexedDB may still be available when localStorage is disabled.
  }
  await access("readwrite", (store) => store.clear());
}
