import { db } from '@/server/db/client';
import { assertCan, type Actor } from '@/server/auth/policy';
import { idSchema } from '@/lib/schemas';
import type { ServiceContext } from './context';
export function custodyServices(context: ServiceContext = {}) {
  return {
    async timelineForItem(actor: Actor, input: unknown) {
      assertCan(actor, 'custody.read');
      const itemId = idSchema.parse(input);
      const rows = await (context.tx ?? db).custodyEvent.findMany({
        where: { itemId },
        include: {
          actor: { select: { id: true, name: true, role: true } },
          subjectUser: { select: { id: true, name: true } },
        },
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      });
      return rows.map((row) => {
        const display = (person: { id: string; name: string } | null) =>
          person
            ? actor.role === 'MANAGER' || person.id === actor.id
              ? person.name
              : 'Another borrower'
            : null;
        const data =
          row.data && typeof row.data === 'object' && !Array.isArray(row.data) ? row.data : {};
        return {
          id: row.id,
          type: row.type,
          occurredAt: row.occurredAt,
          actor:
            actor.role !== 'MANAGER' && row.actor.role === 'MANAGER'
              ? 'Lab manager'
              : display(row.actor),
          subject: display(row.subjectUser),
          grade: typeof data.grade === 'string' ? data.grade : null,
          notes: typeof data.notes === 'string' ? data.notes : null,
          photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : null,
        };
      });
    },
  };
}
export const custody = custodyServices();
