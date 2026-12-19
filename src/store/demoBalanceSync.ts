export function shouldRestoreTradexBalance(
  localUpdatedAt: number,
  remoteUpdatedAt: number | undefined,
  remotePersisted: boolean,
) {
  if (!remotePersisted) return false;
  if (remoteUpdatedAt === undefined || !Number.isFinite(remoteUpdatedAt)) return true;
  return !Number.isFinite(localUpdatedAt) || remoteUpdatedAt > localUpdatedAt;
}
