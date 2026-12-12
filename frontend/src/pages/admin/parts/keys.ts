// Query keys two Admin areas share: suspending an account takes its store down, and the store's page names its owner.
// One key, one shape: the lists are the API's pages (UserList, StoreList), a record is one AdminUser or AdminStore.

export const USER_LISTS = ["admin-users"] as const;
export const USER_RECORDS = ["admin-user"] as const;
export const userKey = (id: string) => [...USER_RECORDS, id] as const;

export const STORE_LISTS = ["admin-stores"] as const;
export const STORE_RECORDS = ["admin-store"] as const;
export const storeKey = (id: string) => [...STORE_RECORDS, id] as const;
