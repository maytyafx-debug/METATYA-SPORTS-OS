import assert from "node:assert/strict";
import test from "node:test";
import { createServerClient } from "@supabase/ssr";
import { createClient, type Session } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const APP_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://127.0.0.1:3000";
const TENANT_ID = "20000000-0000-4000-8000-000000000001";
const DIRECT_MEMBER_ID = "20000000-0000-4000-8000-000000000030";
const RECOVERY_MEMBER_ID = "20000000-0000-4000-8000-000000000031";
const PASSWORD = "Local-E2E-Only-Password-2027!";

assert.ok(SUPABASE_URL && ANON_KEY && SERVICE_KEY, "local Supabase environment is required");

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});

type CreatedUser = { id: string; email: string };

async function createConfirmedUser(email: string): Promise<CreatedUser> {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  assert.ifError(error);
  const user = data.user;
  assert.ok(user);
  assert.ok(user.id);
  return { id: user.id, email };
}

async function createCookieHeader(session: Session): Promise<string> {
  const jar = new Map<string, string>();
  const ssr = createServerClient(SUPABASE_URL, ANON_KEY, {
    cookies: {
      getAll: () => [...jar.entries()].map(([name, value]) => ({ name, value })),
      setAll: (items) => items.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const { error } = await ssr.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  });
  assert.ifError(error);
  assert.ok(jar.size > 0, "SSR session must be serialized into request cookies");
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

async function signIn(email: string) {
  const client = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  assert.ifError(error);
  assert.ok(data.session);
  return { client, session: data.session };
}

async function callApi(
  path: string,
  cookie: string,
  options: { method?: string; tenant?: string; body?: unknown } = {},
) {
  const response = await fetch(new URL(path, APP_URL), {
    method: options.method ?? "GET",
    headers: {
      cookie,
      "x-tenant-id": options.tenant ?? TENANT_ID,
      ...(options.body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  const text = await response.text();
  let payload: Record<string, any> = {};
  try { payload = text ? JSON.parse(text) : {}; } catch { payload = { raw: text }; }
  return { response, payload };
}

async function seedFixture() {
  const manager = await createConfirmedUser("e2e-manager@example.test");
  const coach = await createConfirmedUser("e2e-coach@example.test");

  const { error: tenantError } = await admin.from("sports_tenants").insert({
    id: TENANT_ID,
    name: "METATYA Isolated E2E Tenant",
    slug: "metatya-member-e2e",
    status: "active",
  });
  assert.ifError(tenantError);

  const { error: membershipsError } = await admin.from("sports_tenant_memberships").insert([
    { tenant_id: TENANT_ID, user_id: manager.id, role: "owner", status: "active" },
    { tenant_id: TENANT_ID, user_id: coach.id, role: "coach", status: "active" },
  ]);
  assert.ifError(membershipsError);

  const { error: membersError } = await admin.from("sports_members").insert([
    {
      id: DIRECT_MEMBER_ID,
      tenant_id: TENANT_ID,
      full_name: "E2E Direct Invitation Member",
      sport_type: "volleyball",
      phone: "+12025550131",
      status: "inactive",
      birth_date: "2000-01-01",
      membership_number: "E2E-001",
      category: "adult",
    },
    {
      id: RECOVERY_MEMBER_ID,
      tenant_id: TENANT_ID,
      full_name: "E2E Recovery Member",
      sport_type: "volleyball",
      phone: "+12025550132",
      status: "inactive",
      birth_date: "2001-01-01",
      membership_number: "E2E-002",
      category: "adult",
    },
  ]);
  assert.ifError(membersError);

  return { manager, coach };
}

test("member onboarding: manager authorization, denial, invitation, recovery, acceptance and re-login", async () => {
  const { manager, coach } = await seedFixture();
  const managerLogin = await signIn(manager.email);
  const coachLogin = await signIn(coach.email);
  const managerCookie = await createCookieHeader(managerLogin.session);
  const coachCookie = await createCookieHeader(coachLogin.session);

  // An ordinary authenticated staff role must not be able to invite members.
  const denied = await callApi("/api/sports/member-accounts/provision", coachCookie, {
    method: "POST",
    body: {
      member_id: DIRECT_MEMBER_ID,
      email: "e2e-denied@example.test",
      idempotency_key: "20000000-0000-4000-8000-000000000099",
    },
  });
  assert.equal(denied.response.status, 403);
  assert.match(String(denied.payload.error), /مالک یا مدیر/);

  // Owner can invite; the operation, Auth identity, membership and member link must complete.
  const directKey = "20000000-0000-4000-8000-000000000041";
  const invited = await callApi("/api/sports/member-accounts/provision", managerCookie, {
    method: "POST",
    body: {
      member_id: DIRECT_MEMBER_ID,
      email: "e2e-athlete-direct@example.test",
      idempotency_key: directKey,
    },
  });
  assert.equal(invited.response.status, 201, JSON.stringify(invited.payload));
  assert.equal(invited.payload.state, "completed");
  assert.ok(invited.payload.operation_id);
  assert.ok(invited.payload.user_id);

  // Repeating the same idempotency key must not send a second Auth invitation.
  const duplicate = await callApi("/api/sports/member-accounts/provision", managerCookie, {
    method: "POST",
    body: {
      member_id: DIRECT_MEMBER_ID,
      email: "e2e-athlete-direct@example.test",
      idempotency_key: directKey,
    },
  });
  assert.equal(duplicate.response.status, 200);
  assert.equal(duplicate.payload.operation_id, invited.payload.operation_id);
  const directUsers = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  assert.ifError(directUsers.error);
  assert.equal(
    (directUsers.data.users ?? []).filter((user) =>
      user.email === "e2e-athlete-direct@example.test" &&
      user.user_metadata?.invited_member_id === DIRECT_MEMBER_ID
    ).length,
    1,
    "idempotent retry must preserve a single Auth identity",
  );

  const detail = await callApi(
    `/api/sports/member-accounts/provision?operation_id=${invited.payload.operation_id}`,
    managerCookie,
  );
  assert.equal(detail.response.status, 200);
  assert.equal(detail.payload.operation.state, "completed");
  assert.ok(detail.payload.events.some((event: any) => event.event_type === "operation_started"));
  assert.ok(detail.payload.events.some((event: any) => event.to_state === "completed"));

  // Create a deliberately interrupted, but recoverable, invitation operation.
  const recoveryEmail = "e2e-athlete-recovery@example.test";
  const recoveryKey = "20000000-0000-4000-8000-000000000042";
  const { data: operationId, error: startError } = await admin.rpc(
    "start_sports_member_provisioning_operation",
    {
      p_tenant_id: TENANT_ID,
      p_member_id: RECOVERY_MEMBER_ID,
      p_requested_by: manager.id,
      p_email: recoveryEmail,
      p_idempotency_key: recoveryKey,
    },
  );
  assert.ifError(startError);
  assert.ok(operationId);

  const { data: recoveryInvite, error: inviteError } = await admin.auth.admin.inviteUserByEmail(
    recoveryEmail,
    {
      data: {
        sports_os_invited: true,
        invited_tenant_id: TENANT_ID,
        invited_member_id: RECOVERY_MEMBER_ID,
      },
      redirectTo: `${APP_URL}/portal/accept-invitation?tenant=${TENANT_ID}`,
    },
  );
  assert.ifError(inviteError);
  const recoveryUser = recoveryInvite.user;
  assert.ok(recoveryUser);
  assert.ok(recoveryUser.id);

  const { data: transitioned, error: transitionError } = await admin.rpc(
    "transition_sports_member_provisioning_operation",
    {
      p_operation_id: operationId,
      p_tenant_id: TENANT_ID,
      p_expected_state: "started",
      p_next_state: "invite_created",
      p_actor_id: manager.id,
      p_safe_details: { e2e_interruption: "after_auth_invite" },
      p_auth_user_id: recoveryUser.id,
      p_claim_token: null,
    },
  );
  assert.ifError(transitionError);
  assert.equal(transitioned, true);

  const { error: membershipInsertError } = await admin.from("sports_tenant_memberships").insert({
    tenant_id: TENANT_ID,
    user_id: recoveryUser.id,
    role: "member",
    status: "invited",
  });
  assert.ifError(membershipInsertError);

  const recovered = await callApi("/api/sports/member-accounts/provision/recover", managerCookie, {
    method: "POST",
    body: { operation_id: operationId },
  });
  assert.equal(recovered.response.status, 200, JSON.stringify(recovered.payload));
  assert.equal(recovered.payload.state, "completed");
  assert.equal(recovered.payload.operation_id, operationId);

  const { data: recoveredLink, error: recoveredLinkError } = await admin
    .from("sports_member_accounts")
    .select("user_id")
    .eq("tenant_id", TENANT_ID)
    .eq("member_id", RECOVERY_MEMBER_ID)
    .single();
  assert.ifError(recoveredLinkError);
  assert.ok(recoveredLink);
  assert.equal(recoveredLink.user_id, recoveryUser.id);

  const { data: recoveredEvents, error: recoveredEventsError } = await admin
    .from("sports_member_provisioning_events")
    .select("event_type,to_state")
    .eq("operation_id", operationId)
    .eq("tenant_id", TENANT_ID);
  assert.ifError(recoveredEventsError);
  assert.ok(recoveredEvents.some((event) => event.event_type === "recovery_claimed"));
  assert.ok(recoveredEvents.some((event) => event.to_state === "completed"));

  // Accept the invitation through the real API; this must not activate sports membership.
  const { error: confirmError } = await admin.auth.admin.updateUserById(recoveryUser.id, {
    email_confirm: true,
    password: PASSWORD,
  });
  assert.ifError(confirmError);

  const athleteLogin = await signIn(recoveryEmail);
  const athleteCookie = await createCookieHeader(athleteLogin.session);
  const accepted = await callApi("/api/sports/member-accounts/accept-invitation", athleteCookie, {
    method: "POST",
  });
  assert.equal(accepted.response.status, 200, JSON.stringify(accepted.payload));
  assert.equal(accepted.payload.ok, true);

  const { data: acceptedMembership, error: acceptedMembershipError } = await admin
    .from("sports_tenant_memberships")
    .select("status,role")
    .eq("tenant_id", TENANT_ID)
    .eq("user_id", recoveryUser.id)
    .single();
  assert.ifError(acceptedMembershipError);
  assert.equal(acceptedMembership.status, "active");
  assert.equal(acceptedMembership.role, "member");

  const { data: stillInactive, error: memberStatusError } = await admin
    .from("sports_members")
    .select("status")
    .eq("id", RECOVERY_MEMBER_ID)
    .eq("tenant_id", TENANT_ID)
    .single();
  assert.ifError(memberStatusError);
  assert.equal(stillInactive.status, "inactive", "account acceptance must not activate sports membership");

  // Logout and authenticate again; the account must remain usable after a fresh login.
  const { error: signOutError } = await athleteLogin.client.auth.signOut();
  assert.ifError(signOutError);
  const relogin = await signIn(recoveryEmail);
  const { data: verifiedUser, error: verifiedUserError } = await relogin.client.auth.getUser();
  assert.ifError(verifiedUserError);
  assert.ok(verifiedUser.user);
  assert.equal(verifiedUser.user.id, recoveryUser.id);

  const reloginCookie = await createCookieHeader(relogin.session);
  const repeatedAcceptance = await callApi(
    "/api/sports/member-accounts/accept-invitation",
    reloginCookie,
    { method: "POST" },
  );
  assert.equal(repeatedAcceptance.response.status, 200);
  assert.equal(repeatedAcceptance.payload.ok, true);
  assert.equal(repeatedAcceptance.payload.already_active, true);

  // Authenticated client roles must not be granted direct access to service-only provisioning RPCs.
  const { data: forbiddenRpc, error: forbiddenRpcError } = await coachLogin.client.rpc(
    "start_sports_member_provisioning_operation",
    {
      p_tenant_id: TENANT_ID,
      p_member_id: DIRECT_MEMBER_ID,
      p_requested_by: coach.id,
      p_email: "e2e-forbidden-rpc@example.test",
      p_idempotency_key: "20000000-0000-4000-8000-000000000098",
    },
  );
  assert.ok(forbiddenRpcError || !forbiddenRpc, "authenticated client must not execute service-only RPC");
});
