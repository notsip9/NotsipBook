import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import {
  calculateCommissionAmount,
  cashOperationMatchesRequest,
  liquidityAdjustmentMatchesRequest,
} from "../wallet-service/src/lib/agent-operations";

describe("agent commission calculation", () => {
  it("calculates basis-point commission with currency rounding", () => {
    assert.equal(
      calculateCommissionAmount(new Prisma.Decimal("1234.56"), 150).toFixed(2),
      "18.52",
    );
  });

  it("returns zero for disabled or invalid commission rates", () => {
    assert.equal(calculateCommissionAmount(new Prisma.Decimal("500"), 0).toFixed(2), "0.00");
    assert.equal(calculateCommissionAmount(new Prisma.Decimal("500"), -10).toFixed(2), "0.00");
    assert.equal(calculateCommissionAmount(new Prisma.Decimal("500"), 1.5).toFixed(2), "0.00");
  });
});

describe("agent liquidity-adjustment idempotency", () => {
  it("matches the same balance, direction, agent, and amount", () => {
    const operation = {
      type: "FLOAT_ADJUSTMENT" as const,
      agentId: "agent-1",
      amountNotsip: new Prisma.Decimal("500"),
      cashAmountRwf: new Prisma.Decimal("0"),
      metadata: {
        balanceType: "FLOAT_NOTSIP",
        direction: "CREDIT",
      },
    };

    assert.equal(
      liquidityAdjustmentMatchesRequest(operation, {
        agentId: "agent-1",
        balanceType: "FLOAT_NOTSIP",
        direction: "CREDIT",
        amount: new Prisma.Decimal("500.00"),
      }),
      true,
    );
    assert.equal(
      liquidityAdjustmentMatchesRequest(operation, {
        agentId: "agent-1",
        balanceType: "FLOAT_NOTSIP",
        direction: "DEBIT",
        amount: new Prisma.Decimal("500.00"),
      }),
      false,
    );
  });
});

describe("agent cash-operation idempotency", () => {
  const operation = {
    type: "CASH_IN" as const,
    agentId: "agent-1",
    customerId: "customer-1",
    amountNotsip: new Prisma.Decimal("100.00"),
    cashAmountRwf: new Prisma.Decimal("130000.00"),
  };

  it("matches only retries with the same financial details", () => {
    assert.equal(
      cashOperationMatchesRequest(operation, {
        type: "CASH_IN",
        agentId: "agent-1",
        customerId: "customer-1",
        amountNotsip: new Prisma.Decimal("100"),
        cashAmountRwf: new Prisma.Decimal("130000"),
      }),
      true,
    );
    assert.equal(
      cashOperationMatchesRequest(operation, {
        type: "CASH_OUT",
        agentId: "agent-1",
        customerId: "customer-1",
        amountNotsip: new Prisma.Decimal("100"),
        cashAmountRwf: new Prisma.Decimal("130000"),
      }),
      false,
    );
    assert.equal(
      cashOperationMatchesRequest(operation, {
        type: "CASH_IN",
        agentId: "agent-1",
        customerId: "customer-1",
        amountNotsip: new Prisma.Decimal("101"),
        cashAmountRwf: new Prisma.Decimal("130000"),
      }),
      false,
    );
  });
});
