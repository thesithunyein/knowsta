import assert from "node:assert/strict";
import test from "node:test";
import { QUOTER_V2, quoteRepayment } from "./uniswap.mjs";

test("quotes exact USDC output at one Ethereum block and takes the lowest WETH input", async () => {
  const fees = [];
  const rpc = async (method, args) => {
    if (method === "eth_blockNumber") return "0x123";
    assert.equal(method, "eth_call");
    const [{ to, data }, block] = args;
    assert.equal(to, QUOTER_V2);
    assert.equal(block, "0x123");
    assert.equal(data.slice(0, 10), "0xbd21704a");
    const [input, output, amount, fee, limit] = data.slice(10).match(/.{64}/g);
    assert.equal(input.slice(-40).toLowerCase(), "c02aaa39b223fe8d0a0e5c4f27ead9083c756cc2");
    assert.equal(output.slice(-40).toLowerCase(), "a0b86991c6218b36c1d19d4a2e9eb0ce3606eb48");
    assert.equal(BigInt("0x" + amount), 164_950_000n);
    assert.equal(BigInt("0x" + limit), 0n);
    const tier = Number.parseInt(fee, 16);
    fees.push(tier);
    if (tier === 100) throw new Error("Pool unavailable");
    const weth = tier === 500 ? 7n : 8n;
    return "0x" + weth.toString(16).padStart(64, "0") + "0".repeat(192);
  };
  assert.deepEqual(await quoteRepayment(16_495, rpc), { amountIn: 7n, fee: 500, block: 291n });
  assert.deepEqual(fees, [100, 500, 3000, 10000]);
});

test("rejects zero repayments and unavailable pools", async () => {
  await assert.rejects(quoteRepayment(0, () => assert.fail("No RPC call expected")), /at least one cent/);
  await assert.rejects(
    quoteRepayment(1, async (method) => method === "eth_blockNumber" ? "0x123" : "0x"),
    /No direct WETH\/USDC quote/,
  );
});
