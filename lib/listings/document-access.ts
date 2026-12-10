export function canManagePropertyDocuments(input: {
  role: string | null | undefined;
  propertyOwnerId: string | null;
  propertyAgentId: string | null;
  userOwnerId: string | null;
  userAgentId: string | null;
}): boolean {
  return input.role === "admin"
    || (input.role === "owner" && input.userOwnerId !== null && input.propertyOwnerId === input.userOwnerId)
    || (input.role === "agent" && input.userAgentId !== null && input.propertyAgentId === input.userAgentId);
}
