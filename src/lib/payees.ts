import { prisma } from "@/lib/prisma";

export const payeeInclude = { holderUser: { select: { id: true, name: true, email: true, stripePayoutsReady: true } } } as const;

// Returns an error message, or null if the name and holder are usable.
export async function checkPayee(coopId: string, name: string, holderUserId: string | null, ignoreId?: string) {
  if (!name) return "A payee needs a name";
  const clash = await prisma.payee.findFirst({
    where: { coopId, name: { equals: name, mode: "insensitive" }, ...(ignoreId ? { id: { not: ignoreId } } : {}) },
  });
  if (clash) return `There is already a payee named ${clash.name}`;
  if (holderUserId) {
    const member = await prisma.coopMember.findUnique({ where: { coopId_userId: { coopId, userId: holderUserId } } });
    if (!member) return "The account holder must be a member of this co-op";
  }
  return null;
}
