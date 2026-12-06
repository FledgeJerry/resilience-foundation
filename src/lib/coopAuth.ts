import { prisma } from "@/lib/prisma";

export async function requireCoopOwner(userId: string, coopId: string) {
  const m = await prisma.coopMember.findUnique({ where: { coopId_userId: { coopId, userId } } });
  return m?.role === "OWNER" ? m : null;
}

export async function requireCoopMember(userId: string, coopId: string) {
  return prisma.coopMember.findUnique({ where: { coopId_userId: { coopId, userId } } });
}
