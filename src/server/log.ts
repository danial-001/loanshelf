export type MutationLog = {
  requestId: string;
  actorId?: string;
  action: string;
  itemId?: string;
  durationMs: number;
  outcome: 'success' | 'failure';
};
// Explicit fields prevent request bodies, passwords, tokens and emails leaking into logs.
export function logMutation(entry: MutationLog) {
  console.info(
    JSON.stringify({
      level: 'info',
      msg: 'mutation',
      requestId: entry.requestId,
      actorId: entry.actorId,
      action: entry.action,
      itemId: entry.itemId,
      durationMs: entry.durationMs,
      outcome: entry.outcome,
    }),
  );
}
