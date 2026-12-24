import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const baseUrl = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const bucket = "sports-member-identity-documents";

for (const [name, value] of Object.entries({ baseUrl, anonKey, serviceKey })) {
  assert.ok(value, `Missing local-only environment variable: ${name}`);
}
assert.match(baseUrl, /^http:\/\/(127\.0\.0\.1|localhost):54321$/, "Refusing to run against any non-local Supabase URL");

const tenantId = randomUUID();
const memberId = randomUUID();
const documentId = randomUUID();
const suffix = randomUUID().slice(0, 8);
const password = `LocalOnly-${randomUUID()}Aa9!`;
const managerEmail = `manager-${suffix}@example.test`;
const athleteEmail = `athlete-${suffix}@example.test`;
const objectPath = `${tenantId}/${memberId}/${documentId}.pdf`;
const pdf = new TextEncoder().encode("%PDF-1.4\n% synthetic identity document fixture\n%%EOF");

async function request(path, { method = "GET", token = serviceKey, key = serviceKey, body, rawBody, headers = {} } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${token}`,
      ...(body === undefined && rawBody === undefined ? {} : { "Content-Type": "application/json" }),
      ...headers,
    },
    body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!response.ok) {
    throw new Error(`${method} ${path} failed (${response.status}): ${typeof data === "string" ? data : JSON.stringify(data)}`);
  }
  return { response, data };
}

async function createAuthUser(email) {
  const { data } = await request("/auth/v1/admin/users", {
    method: "POST",
    body: { email, password, email_confirm: true },
  });
  assert.ok(data?.id, "Auth admin must create a synthetic user");
  return data;
}

async function signIn(email) {
  const { data } = await request("/auth/v1/token?grant_type=password", {
    method: "POST",
    key: anonKey,
    token: anonKey,
    body: { email, password },
  });
  assert.ok(data?.access_token, "Password sign-in must return an access token");
  return data.access_token;
}

async function rest(method, table, query = "", body, token = serviceKey) {
  return request(`/rest/v1/${table}${query ? `?${query}` : ""}`, {
    method, token, body,
    headers: body === undefined ? {} : { Prefer: "return=representation" },
  });
}

let manager;
let athlete;
let storageUploaded = false;
let metadataInserted = false;
let tenantInserted = false;
let memberInserted = false;
let managerMembershipInserted = false;
let athleteMembershipInserted = false;
let accountLinkInserted = false;

try {
  manager = await createAuthUser(managerEmail);
  athlete = await createAuthUser(athleteEmail);

  await rest("POST", "sports_tenants", "", {
    id: tenantId, name: "Synthetic Local Integration Tenant", slug: `ci-${suffix}`, status: "active",
  });
  tenantInserted = true;

  await rest("POST", "sports_tenant_memberships", "", [
    { tenant_id: tenantId, user_id: manager.id, role: "owner", status: "active" },
    { tenant_id: tenantId, user_id: athlete.id, role: "member", status: "active" },
  ]);
  managerMembershipInserted = true;
  athleteMembershipInserted = true;

  await rest("POST", "sports_members", "", {
    id: memberId, tenant_id: tenantId, full_name: "Synthetic Local Athlete",
    sport_type: "تیراندازی", status: "inactive",
    membership_number: `CI-${suffix}`, category: "adult",
  });
  memberInserted = true;

  await rest("POST", "sports_member_accounts", "", {
    tenant_id: tenantId, member_id: memberId, user_id: athlete.id, linked_by: manager.id,
  });
  accountLinkInserted = true;

  const managerToken = await signIn(managerEmail);
  const athleteToken = await signIn(athleteEmail);

  const { data: candidates } = await request("/rest/v1/rpc/list_sports_member_link_candidates", {
    method: "POST", token: managerToken, key: anonKey, body: { p_tenant_id: tenantId },
  });
  assert.ok(Array.isArray(candidates) && candidates.some((row) => row.user_id === athlete.id),
    "Manager session must see the synthetic linked athlete candidate");

  await request(`/storage/v1/object/${bucket}/${objectPath}`, {
    method: "POST", token: athleteToken, key: anonKey, rawBody: pdf,
    headers: { "Content-Type": "application/pdf", "x-upsert": "false" },
  });
  storageUploaded = true;

  await rest("POST", "sports_member_identity_documents", "", {
    id: documentId, tenant_id: tenantId, member_id: memberId, uploaded_by: athlete.id,
    document_type: "national_id", storage_path: objectPath, mime_type: "application/pdf",
    file_size: pdf.byteLength, original_file_name: "synthetic-id.pdf",
  }, athleteToken);
  metadataInserted = true;

  const { data: documentDecision } = await request("/rest/v1/rpc/review_sports_member_identity_document", {
    method: "POST", token: managerToken, key: anonKey,
    body: {
      p_document_id: documentId, p_tenant_id: tenantId,
      p_review_status: "approved", p_note: "Local synthetic document review",
    },
  });
  assert.equal(documentDecision?.review_status, "approved", "Manager review RPC must approve the synthetic document");

  const { data: identityDecision } = await request("/rest/v1/rpc/review_sports_member_identity", {
    method: "POST", token: managerToken, key: anonKey,
    body: {
      p_member_id: memberId, p_tenant_id: tenantId,
      p_review_status: "verified", p_note: "Local synthetic identity verification",
      p_activate: false,
    },
  });
  assert.equal(identityDecision?.identity_review_status, "verified");
  assert.equal(identityDecision?.activated, false, "Identity verification must not activate sports membership");

  const { data: beforeActivation } = await rest(
    "GET", "sports_members",
    `select=id,status,identity_review_status&id=eq.${memberId}`, undefined, managerToken,
  );
  assert.equal(beforeActivation?.[0]?.status, "inactive",
    "Identity verification alone must leave sports membership inactive");

  const { data: activationDecision } = await request("/rest/v1/rpc/review_sports_member_identity", {
    method: "POST", token: managerToken, key: anonKey,
    body: {
      p_member_id: memberId, p_tenant_id: tenantId,
      p_review_status: "verified", p_note: "Local synthetic membership activation",
      p_activate: true,
    },
  });
  assert.equal(activationDecision?.activated, true, "Manager must activate only after approved identity evidence");
  assert.equal(activationDecision?.status, "active");

  const anonymousDownload = await fetch(`${baseUrl}/storage/v1/object/authenticated/${bucket}/${objectPath}`, {
    headers: { apikey: anonKey },
  });
  assert.equal(anonymousDownload.ok, false, "Private identity document must not be readable anonymously");

  const athleteLogout = await request("/auth/v1/logout", {
    method: "POST", token: athleteToken, key: anonKey,
  });
  assert.ok(athleteLogout.response.ok, "Athlete session must log out");

  const returningAthleteToken = await signIn(athleteEmail);
  const { data: recovered } = await rest(
    "GET", "sports_member_identity_documents",
    `select=id,review_status,member_id&id=eq.${documentId}`, undefined, returningAthleteToken,
  );
  assert.equal(recovered?.length, 1, "Athlete must recover the document record after signing in again");
  assert.equal(recovered[0].review_status, "approved", "Approved review state must persist after a new session");

  const { data: recoveredMember } = await rest(
    "GET", "sports_members",
    `select=id,status,identity_review_status,membership_activated_at&id=eq.${memberId}`, undefined, managerToken,
  );
  assert.equal(recoveredMember?.[0]?.status, "active", "Activated membership must persist after athlete re-login");
  assert.equal(recoveredMember?.[0]?.identity_review_status, "verified");
  assert.ok(recoveredMember?.[0]?.membership_activated_at, "Activation timestamp must persist");

  const { data: decisions } = await rest(
    "GET", "sports_member_identity_decisions",
    `select=id,activated,to_member_status&member_id=eq.${memberId}&order=created_at.asc`, undefined, managerToken,
  );
  assert.equal(decisions?.length, 2, "Identity verification and activation must each produce an audit decision");
  assert.equal(decisions?.[0]?.activated, false);
  assert.equal(decisions?.[1]?.activated, true);
  assert.equal(decisions?.[1]?.to_member_status, "active");

  const authenticatedDownload = await fetch(`${baseUrl}/storage/v1/object/authenticated/${bucket}/${objectPath}`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${returningAthleteToken}` },
  });
  assert.equal(authenticatedDownload.ok, true, "Returning athlete must be able to retrieve their private document");

  console.log(JSON.stringify({
    result: "passed",
    scope: "local Supabase Auth + Postgres/RLS + Storage service integration",
    checks: [
      "synthetic manager and athlete Auth accounts created",
      "manager session and tenant-scoped account-link candidate lookup",
      "synthetic member account linked",
      "authenticated private Storage upload",
      "manager document review and audited identity verification without automatic activation",
      "explicit membership activation after approved identity evidence",
      "activation and audit history persistence after re-login",
      "anonymous document read denied",
      "logout, password re-login, persisted review recovery",
      "private document read restored for the authenticated athlete",
    ],
  }, null, 2));
} finally {
  const cleanup = async (label, fn) => {
    try { await fn(); } catch (error) { console.error(`Cleanup warning (${label}): ${error.message}`); }
  };

  if (storageUploaded) {
    await cleanup("storage object", () => request("/storage/v1/object", {
      method: "DELETE", body: { prefixes: [objectPath] },
    }));
  }
  if (metadataInserted) {
    await cleanup("identity document", () => rest("DELETE", "sports_member_identity_documents", `id=eq.${documentId}`));
  }
  if (accountLinkInserted) {
    await cleanup("member account link", () => rest("DELETE", "sports_member_accounts", `tenant_id=eq.${tenantId}&member_id=eq.${memberId}`));
  }
  if (memberInserted) {
    await cleanup("member", () => rest("DELETE", "sports_members", `id=eq.${memberId}`));
  }
  if (managerMembershipInserted || athleteMembershipInserted) {
    await cleanup("tenant memberships", () => rest("DELETE", "sports_tenant_memberships", `tenant_id=eq.${tenantId}`));
  }
  if (tenantInserted) {
    await cleanup("tenant", () => rest("DELETE", "sports_tenants", `id=eq.${tenantId}`));
  }
  if (athlete?.id) {
    await cleanup("athlete Auth user", () => request(`/auth/v1/admin/users/${athlete.id}`, { method: "DELETE" }));
  }
  if (manager?.id) {
    await cleanup("manager Auth user", () => request(`/auth/v1/admin/users/${manager.id}`, { method: "DELETE" }));
  }
}
