export type TenantRole = "owner" | "admin" | "referee" | "coach" | "staff" | "member";

const ROLE_CAPABILITIES: Record<TenantRole, readonly string[]> = {
  owner: [
    "members:read", "members:create", "members:update", "members:archive",
    "personnel:read", "personnel:create", "personnel:update", "personnel:archive",
    "events:read", "events:create", "events:update", "events:cancel",
    "results:read", "results:create", "results:update", "results:void", "results:publish",
    "competitions:read", "competitions:manage", "competitions:review",
    "memberships:manage",
    "dues:manage",
    "organization:read", "organization:manage",
    "documents:manage",
    "assets:read", "assets:create", "assets:update", "assets:archive",
    "finance:read", "settings:read",
  ],
  admin: [
    "members:read", "members:create", "members:update", "members:archive",
    "personnel:read", "personnel:create", "personnel:update", "personnel:archive",
    "events:read", "events:create", "events:update", "events:cancel",
    "results:read", "results:create", "results:update", "results:publish",
    "competitions:read", "competitions:manage", "competitions:review",
    "memberships:manage",
    "dues:manage",
    "organization:read", "organization:manage",
    "documents:manage",
    "assets:read", "assets:create", "assets:update", "assets:archive",
    "finance:read", "settings:read",
  ],
  referee: ["members:read", "events:read", "results:read", "results:create"],
  coach: ["members:read", "events:read", "events:create", "results:read", "results:create"],
  staff: [
    "members:read", "members:create", "members:update",
    "personnel:read", "personnel:create", "personnel:update",
    "events:read", "events:create", "results:read", "results:create",
    "organization:read", "assets:read", "assets:create", "assets:update",
  ],
  member: ["events:read", "results:read"],
};

export type TenantCapability =
  | "members:read" | "members:create" | "members:update" | "members:archive" | "members:delete"
  | "personnel:read" | "personnel:create" | "personnel:update" | "personnel:archive"
  | "events:read" | "events:create" | "events:update" | "events:cancel"
  | "results:read" | "results:create" | "results:update" | "results:void" | "results:publish"
  | "competitions:read" | "competitions:manage" | "competitions:review" | "competitions:apply"
  | "memberships:manage" | "dues:manage"
  | "organization:read" | "organization:manage" | "documents:manage"
  | "assets:read" | "assets:create" | "assets:update" | "assets:archive"
  | "finance:read" | "settings:read";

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
export const canManageDues = (role: string) => hasTenantCapability(role, "dues:manage");
export const canReadOrganization = (role: string) => hasTenantCapability(role, "organization:read");
export const canManageOrganization = (role: string) => hasTenantCapability(role, "organization:manage");
export const canManageDocuments = (role: string) => hasTenantCapability(role, "documents:manage");
export const canReadAssets = (role: string) => hasTenantCapability(role, "assets:read");
export const canCreateAssets = (role: string) => hasTenantCapability(role, "assets:create");
export const canUpdateAssets = (role: string) => hasTenantCapability(role, "assets:update");
export const canArchiveAssets = (role: string) => hasTenantCapability(role, "assets:archive");
export const canReadFinance = (role: string) => hasTenantCapability(role, "finance:read");
export const canReadSettings = (role: string) => hasTenantCapability(role, "settings:read");

export const canDeleteMember = (role: string) => hasTenantCapability(role, "members:delete") || canArchiveMember(role);
export const canPublishResults = (role: string) => hasTenantCapability(role, "results:publish");
