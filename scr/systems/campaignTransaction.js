// Every campaign read/modify/write runs in the same origin-wide queue,
// including arena checkpoint payouts. Transactions are short and never cover a fight.
let database;
function storageMutex() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open("tvz-save-lock", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("writers");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { database = null; reject(request.error); };
  });
  return database;
}
export function campaignTransaction(operation) {
  if (typeof window === "undefined" || typeof window.document === "undefined") return operation();
  if (globalThis.navigator?.locks) return navigator.locks.request("tvz-campaign-row", operation);
  // An exclusive IDB transaction also serializes ordinary HTTP tabs that
  // cannot use Web Locks. The localStorage mutation happens in its callback.
  return storageMutex().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction("writers", "readwrite");
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
    tx.objectStore("writers").get(0).onsuccess = () => {
      try { resolve(operation()); } catch (err) { reject(err); }
    };
  }));
}
