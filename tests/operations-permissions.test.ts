import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { UserRole } from "@prisma/client";
import {
  getRolePermissions,
  operationsPermissions,
  wouldRemoveLastActiveSuperAdmin,
} from "../backend/src/lib/operations-permissions";

describe("operations permissions", () => {
  it("keeps ordinary users outside the operations platform", () => {
    assert.deepEqual(getRolePermissions(UserRole.USER), []);
  });

  it("limits agents to their operational workflow", () => {
    const permissions = getRolePermissions(UserRole.AGENT);

    assert.ok(permissions.includes(operationsPermissions.walletCashIn));
    assert.ok(permissions.includes(operationsPermissions.walletCashOut));
    assert.ok(permissions.includes(operationsPermissions.transactionsView));
    assert.ok(!permissions.includes(operationsPermissions.usersManage));
    assert.ok(!permissions.includes(operationsPermissions.walletReverse));
    assert.ok(!permissions.includes(operationsPermissions.walletAdjustLiquidity));
    assert.ok(!permissions.includes(operationsPermissions.treasuryView));
    assert.ok(!permissions.includes(operationsPermissions.treasuryManage));
  });

  it("allows employees to operate without granting administrative mutation rights", () => {
    const permissions = getRolePermissions(UserRole.EMPLOYEE);

    assert.ok(permissions.includes(operationsPermissions.verificationReview));
    assert.ok(permissions.includes(operationsPermissions.moderationManage));
    assert.ok(permissions.includes(operationsPermissions.systemHealthView));
    assert.ok(permissions.includes(operationsPermissions.treasuryView));
    assert.ok(permissions.includes(operationsPermissions.treasuryManage));
    assert.ok(!permissions.includes(operationsPermissions.rolesManage));
    assert.ok(!permissions.includes(operationsPermissions.agentsManage));
    assert.ok(!permissions.includes(operationsPermissions.walletAdjustLiquidity));
  });

  it("grants the complete capability set to legacy and super administrators", () => {
    const expected = Object.values(operationsPermissions).sort();

    assert.deepEqual([...getRolePermissions(UserRole.ADMIN)].sort(), expected);
    assert.deepEqual([...getRolePermissions(UserRole.SUPER_ADMIN)].sort(), expected);
  });

  it("prevents removal of the last active super administrator", () => {
    assert.equal(
      wouldRemoveLastActiveSuperAdmin({
        currentRole: UserRole.SUPER_ADMIN,
        nextRole: UserRole.ADMIN,
        otherActiveSuperAdministrators: 0,
      }),
      true,
    );
    assert.equal(
      wouldRemoveLastActiveSuperAdmin({
        currentRole: UserRole.SUPER_ADMIN,
        nextRole: UserRole.ADMIN,
        otherActiveSuperAdministrators: 1,
      }),
      false,
    );
  });
});
