import { test as base } from '@playwright/test'

export { expect } from '@playwright/test'

declare global {
  interface Window {
    __idb(
      stores: string | string[],
      mode: IDBTransactionMode,
      setup: (tx: IDBTransaction) => void,
    ): Promise<void>
    __idb<T>(
      stores: string | string[],
      mode: IDBTransactionMode,
      setup: (tx: IDBTransaction) => void,
      complete: () => T,
    ): Promise<T>
  }
}

const IDB_HELPER = `
window.__idb = (stores, mode, setup, complete) =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open('garden-journal', 1)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      const tx = db.transaction(Array.isArray(stores) ? stores : [stores], mode)
      tx.oncomplete = () => { db.close(); resolve(complete ? complete() : undefined) }
      tx.onabort = () => { db.close(); reject(tx.error) }
      setup(tx)
    }
  })
`

export const test = base.extend<object>({
  page: async ({ page }, use) => {
    await page.addInitScript(IDB_HELPER)
    await use(page) // eslint-disable-line react-hooks/rules-of-hooks
  },
})
