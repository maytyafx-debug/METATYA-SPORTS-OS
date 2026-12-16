import test from "node:test";
import assert from "node:assert/strict";
import {canCreateMember,canManageMemberships,canReadMembers,canReadReports,canManageContent,canCreateEvent,canPublishResults} from "../lib/tenancy/permissions.ts";
test("owner/admin management",()=>{for(const f of [canCreateMember,canManageMemberships,canReadReports,canManageContent,canCreateEvent,canPublishResults])assert.equal(f("owner"),true);assert.equal(canCreateMember("admin"),true);});
test("registration manager limited",()=>{assert.equal(canCreateMember("registration_manager"),true);assert.equal(canManageMemberships("registration_manager"),true);assert.equal(canManageContent("registration_manager"),false);assert.equal(canPublishResults("registration_manager"),false);});
test("content manager separated from athlete data",()=>{assert.equal(canManageContent("content_manager"),true);assert.equal(canReadMembers("content_manager"),false);assert.equal(canManageMemberships("content_manager"),false);});
test("viewer read-only",()=>{assert.equal(canReadReports("viewer"),true);assert.equal(canReadMembers("viewer"),true);assert.equal(canCreateMember("viewer"),false);assert.equal(canCreateEvent("viewer"),false);assert.equal(canPublishResults("viewer"),false);});
test("legacy and unknown roles",()=>{assert.equal(canReadMembers("referee"),true);assert.equal(canCreateMember("member"),false);assert.equal(canManageContent("staff"),false);assert.equal(canReadReports("unknown"),false);});
