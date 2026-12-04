import assert from "node:assert/strict";
import test from "node:test";
import { importAavePosition, reserveIds } from "./aave.mjs";

const account = "0x0000000000000000000000000000000000000001";
const weth = 0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2n;
const usdc = 0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48n;
const encode = (...values) =>
  "0x" +
  values.map((value) => BigInt(value).toString(16).padStart(64, "0")).join("");

test("imports a single Aave collateral and debt at one block", async () => {
  const rpc = async (method, params) => {
    if (method === "eth_blockNumber") return "0x123";
    assert.equal(method, "eth_call");
    assert.equal(params[1], "0x123");
    const data = params[0].data;
    if (data.startsWith("0x4417a583")) return encode(18);
    if (data.startsWith("0x52751797"))
      return encode(data.endsWith("00") ? weth : usdc);
    if (data.startsWith("0xbf92857c"))
      return encode(1, 123400000001n, 0, 8250, 8000, 1230000000000000000n);
    if (data.startsWith("0x28dd2d01"))
      return encode(2000000000000000000n, 0, 0, 0, 0, 0, 0, 0, 1);
    assert.fail("Unexpected call");
  };
  assert.deepEqual(await importAavePosition(account, rpc), {
    collateral: 2,
    debt: 1234.01,
    threshold: 82.5,
    healthFactor: 1.23,
    block: 291,
    debtAsset: "USDC",
  });
});

test("declines mixed-collateral and debt-free positions", async () => {
  assert.deepEqual(reserveIds(26n), { collateral: [0, 1], debt: [2] });
  await assert.rejects(
    importAavePosition(account, async (method) =>
      method === "eth_blockNumber" ? "0x123" : encode(26),
    ),
    /supports one WETH/,
  );
  await assert.rejects(
    importAavePosition(account, async (method) =>
      method === "eth_blockNumber" ? "0x123" : encode(2),
    ),
    /no active borrow/,
  );
});
