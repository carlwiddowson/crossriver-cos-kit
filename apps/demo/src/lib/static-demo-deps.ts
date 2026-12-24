// Small re-export shim so the static adapter can use crypto.randomUUID without
// importing `node:crypto` directly.
export { CosClient } from "crossriver-cos-sdk";

export function randomUUIDShim(): string {
  return globalThis.crypto.randomUUID();
}
