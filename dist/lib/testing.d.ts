import { i as Database } from "./database-CJU3lEEp.js";
import { t as FileStorage } from "./storage-D9S1RYST.js";
/**
 * The database adapter contract: every adapter must pass it. An adapter's test file calls
 * `databaseContract` with a factory that returns a fresh, empty database.
 */
interface ContractSubject {
  db: Database;
  /** Deletes a post the way a host would, straight in the database (the board itself never deletes posts). */
  deletePost(id: number): Promise<void>;
}
export declare function databaseContract(name: string, setup: () => Promise<ContractSubject>): void;
/**
 * The file storage adapter contract: every adapter must pass it. An adapter's test file calls
 * `storageContract` with a factory that returns its storage, empty or at least without the keys
 * these tests use (each starts with "contract-").
 */
interface StorageContractSubject {
  storage: FileStorage;
}
export declare function storageContract(name: string, setup: () => Promise<StorageContractSubject>): void;
export type { ContractSubject, StorageContractSubject };