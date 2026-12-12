export type TenantRole = "owner" | "admin" | "referee" | "coach" | "staff" | "member";

const ROLE_CAPABILITIES: Record<TenantRole, readonly string[]> = {
  owner: [
    "members:read", "members:create", "members:update", "members:archive",
    "personnel:read", "personnel:create", "personnel:update", "personnel:archive",
    "events:read", "events:create", "events:update", "events:cancel", "events:publish",
    "results:read", "results:create", "results:update", "results:void", "results:publish",
    "memberships:manage",
  ],
  admin: [
    "members:read", "members:create", "members:update", "members:archive",
    "personnel:read", "personnel:create", "personnel:update", "personnel:archive",
    "events:read", "events:create", "events:update", "events:cancel", "events:publish",
    "results:read", "results:create", "results:update", "results:publish",
    "memberships:manage",
  ],
  referee: ["members:read", "events:read", "results:read", "results:create"],
  coach: ["members:read", "events:read", "events:create", "results:read", "results:create"],
  staff: [
    "members:read", "members:create", "members:update",
    "personnel:read", "personnel:create", "personnel:update",
    "events:read", "events:create", "results:read", "results:create",
  ],
  member: ["events:read", "results:read"],
};

export type TenantCapability =
  | "members:read" | "members:create" | "members:update" | "members:archive"
  | "personnel:read" | "personnel:create" | "personnel:update" | "personnel:archive"
  | "events:read" | "events:create" | "events:update" | "events:cancel" | "events:publish"
  | "results:read" | "results:create" | "results:update" | "results:void" | "results:publish"
  | "memberships:manage";

export function hasTenantCapability(role: string, capability: TenantCapability): boolean {
  return Object.prototype.hasOwnProperty.call(ROLE_CAPABILITIES, role)
    && ROLE_CAPABILITIES[role as TenantRole].includes(capability);
}

export const canReadMembers = (role: string) => hasTenantCapability(role, "members:read");
export const canCreateMember = (role: string) => hasTenantCapability(role, "members:create");
export const canUpdateMember = (role: string) => hasTenantCapability(role, "members:update");
export const canArchiveMember = (role: string) => hasTenantCapability(role, "members:archive");
export const canReadPersonnel = (role: string) => hasTenantCapability(role, "personnel:read");
export const canCreatePersonnel = (role: string) => hasTenantCapability(role, "personnel:create");
export const canUpdatePersonnel = (role: string) => hasTenantCapability(role, "personnel:update");
export const canArchivePersonnel = (role: string) => hasTenantCapability(role, "personnel:archive");
export const canReadEvents = (role: string) => hasTenantCapability(role, "events:read");
export const canCreateEvent = (role: string) => hasTenantCapability(role, "events:create");
export const canUpdateEvent = (role: string) => hasTenantCapability(role, "events:update");
export const canCancelEvent = (role: string) => hasTenantCapability(role, "events:cancel");
export const canReadResults = (role: string) => hasTenantCapability(role, "results:read");
export const canCreateResult = (role: string) => hasTenantCapability(role, "results:create");
export const canUpdateResult = (role: string) => hasTenantCapability(role, "results:update");
export const canVoidResult = (role: string) => hasTenantCapability(role, "results:void");
export const canManageMemberships = (role: string) => hasTenantCapability(role, "memberships:manage");

export const canPublishEvents = (role: string) => hasTenantCapability(role, "events:publish");
export const canPublishResults = (role: string) => hasTenantCapability(role, "results:publish");
