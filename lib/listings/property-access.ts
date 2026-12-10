export function canManageListing(
  property: { owner_id: string | null; agent_id: string | null },
  actor: { ownerId: string | null; agentId: string | null },
): boolean {
  return Boolean(
    (actor.ownerId && property.owner_id === actor.ownerId) ||
      (actor.agentId && property.agent_id === actor.agentId),
  );
}

export function canManageListingForRole(
  property: { owner_id: string | null; agent_id: string | null },
  actor: { role: string | null | undefined; ownerId: string | null; agentId: string | null },
): boolean {
  return Boolean(
    (actor.ownerId && property.owner_id === actor.ownerId) ||
      (actor.role === "agent" && actor.agentId && property.agent_id === actor.agentId),
  );
}
