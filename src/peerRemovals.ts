import { randomToken } from "./peerSyncCrypto.ts";

// Keep the bare ID for existing installations. A unique event also distinguishes
// a later removal from a delayed copy of one that predates a fresh invitation.
export function recordRemoval(removed: Set<string>, id: string) {
  removed.add(id);
  removed.add(`${id}:${randomToken()}`);
}

function concerns(event: string, id: string) {
  return event === id || event.startsWith(id + ":");
}

export function pairRemovals(removed: Set<string>, local: string, remote: string) {
  return [...removed].filter(event => concerns(event, local) || concerns(event, remote));
}

// Only an authenticated, one-use invitation can supersede prior removals.
// The exception belongs to this pair and covers only the specific events seen.
export function approvedRemovals(local: string, remote: string, ours: string[], theirs: unknown) {
  if (!Array.isArray(theirs) || theirs.length > 1000 || theirs.some(event =>
    typeof event !== "string" || event.length > 120 || (!concerns(event, local) && !concerns(event, remote)))) {
    throw new Error("Invalid pairing removal history.");
  }
  return [...new Set([...ours, ...theirs])];
}

export function allowsPair(removed: Set<string>, local: string, device: { id: string; superseded?: string[] }) {
  if (!removed.size) return true;
  const accepted = new Set(device.superseded);
  for (const event of removed) {
    if ((concerns(event, local) || concerns(event, device.id)) && !accepted.has(event)) return false;
  }
  return true;
}
