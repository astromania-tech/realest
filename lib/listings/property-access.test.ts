import assert from "node:assert/strict";
import test from "node:test";
import { canManageListing } from "@/lib/listings/property-access";

test("an owner or assigned agent can manage their listing", () => {
  assert.equal(
    canManageListing(
      { owner_id: "owner-record", agent_id: null },
      { ownerId: "owner-record", agentId: null },
    ),
    true,
  );
  assert.equal(
    canManageListing(
      { owner_id: null, agent_id: "agent-record" },
      { ownerId: null, agentId: "agent-record" },
    ),
    true,
  );
});

test("a different owner or agent cannot manage the listing", () => {
  assert.equal(
    canManageListing(
      { owner_id: "owner-record", agent_id: "agent-record" },
      { ownerId: "other-owner", agentId: "other-agent" },
    ),
    false,
  );
  assert.equal(
    canManageListing(
      { owner_id: "owner-record", agent_id: null },
      { ownerId: null, agentId: "agent-record" },
    ),
    false,
  );
});

test("an anonymous viewer cannot manage a listing", () => {
  assert.equal(
    canManageListing(
      { owner_id: "owner-record", agent_id: "agent-record" },
      { ownerId: null, agentId: null },
    ),
    false,
  );
});
