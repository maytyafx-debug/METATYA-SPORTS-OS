export type TenantRole = "owner" | "admin" | "registration_manager" | "content_manager" | "viewer" | "referee" | "coach" | "staff" | "member";
export const ASSIGNABLE_TENANT_ROLES = ["admin", "registration_manager", "content_manager", "viewer", "referee", "coach", "staff", "member"] as const;
export type AssignableTenantRole = typeof ASSIGNABLE_TENANT_ROLES[number];
export function isAssignableTenantRole(role: unknown): role is AssignableTenantRole {
  return typeof role === "string" && (ASSIGNABLE_TENANT_ROLES as readonly string[]).includes(role);
}
const ROLE_CAPABILITIES: Record<TenantRole, readonly string[]> = {
 owner:["members:read","members:create","members:update","members:archive","events:read","events:create","events:update","results:read","results:create","results:update","results:publish","memberships:manage","competitions:read","competitions:manage","competitions:review","reports:read","content:manage"],
 admin:["members:read","members:create","members:update","members:archive","events:read","events:create","events:update","results:read","results:create","results:update","results:publish","memberships:manage","competitions:read","competitions:manage","competitions:review","reports:read","content:manage"],
 registration_manager:["members:read","members:create","members:update","members:archive","memberships:manage","events:read","competitions:read","competitions:review"],
 content_manager:["events:read","results:read","content:manage"],
 viewer:["members:read","events:read","results:read","competitions:read","reports:read"],
 referee:["members:read","events:read","results:read","results:create"],
 coach:[], staff:["reports:read"], member:["competitions:read","competitions:apply"]
};
export type TenantCapability = "members:read"|"members:create"|"members:update"|"members:archive"|"members:delete"|"events:read"|"events:create"|"events:update"|"events:delete"|"results:read"|"results:create"|"results:update"|"results:publish"|"results:delete"|"memberships:manage"|"competitions:read"|"competitions:manage"|"competitions:review"|"competitions:apply"|"reports:read"|"content:manage";
export function hasTenantCapability(role:string, capability:TenantCapability):boolean {
 return Object.prototype.hasOwnProperty.call(ROLE_CAPABILITIES,role) && ROLE_CAPABILITIES[role as TenantRole].includes(capability);
}
export const canReadMembers=(r:string)=>hasTenantCapability(r,"members:read");
export const canCreateMember=(r:string)=>hasTenantCapability(r,"members:create");
export const canUpdateMember=(r:string)=>hasTenantCapability(r,"members:update");
export const canDeleteMember=(r:string)=>hasTenantCapability(r,"members:archive");
export const canReadEvents=(r:string)=>hasTenantCapability(r,"events:read");
export const canCreateEvent=(r:string)=>hasTenantCapability(r,"events:create");
export const canReadResults=(r:string)=>hasTenantCapability(r,"results:read");
export const canCreateResult=(r:string)=>hasTenantCapability(r,"results:create");
export const canUpdateResult=(r:string)=>hasTenantCapability(r,"results:update");
export const canPublishResults=(r:string)=>hasTenantCapability(r,"results:publish");
export const canManageMemberships=(r:string)=>hasTenantCapability(r,"memberships:manage");
export const canReadReports=(r:string)=>hasTenantCapability(r,"reports:read");
export const canManageContent=(r:string)=>hasTenantCapability(r,"content:manage");
