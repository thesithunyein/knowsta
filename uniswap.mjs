import { ethereumRpc } from "./aave.mjs?v=1.3.0";

export const QUOTER_V2 = "0x61fFE014bA17989E743c5F6cB21bF9697530B21e";
const WETH = "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2";
const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const FEES = [100, 500, 3000, 10000];
const EXACT_OUTPUT_SINGLE = "0xbd21704a";

const word = (value) => value.toString(16).replace(/^0x/i, "").padStart(64, "0");

export async function quoteRepayment(cents, rpc = ethereumRpc) {
  if (!Number.isSafeInteger(cents) || cents < 1) {
    throw new Error("Enter a repayment of at least one cent.");
  }

  const amountOut = BigInt(cents) * 10_000n; // USDC has six decimals.
  const block = await rpc("eth_blockNumber", []);
  if (!/^0x[0-9a-f]+$/i.test(block)) throw new Error("Invalid Ethereum block");

  const results = await Promise.allSettled(FEES.map(async (fee) => {
    // quoteExactOutputSingle((tokenIn, tokenOut, amount, fee, sqrtPriceLimitX96)).
    // A zero price limit lets QuoterV2 reject a partially filled exact output.
    const data = EXACT_OUTPUT_SINGLE + [WETH, USDC, amountOut, fee, 0].map(word).join("");
    const result = await rpc("eth_call", [{ to: QUOTER_V2, data }, block]);
    if (!/^0x[0-9a-f]{256}$/i.test(result)) throw new Error("Invalid QuoterV2 response");
    const amountIn = BigInt(result.slice(0, 66));
    if (amountIn === 0n) throw new Error("Empty quote");
    return { amountIn, fee };
  }));

  let best;
  for (const result of results) {
    if (result.status === "fulfilled" && (!best || result.value.amountIn < best.amountIn)) {
      best = result.value;
    }
  }
  if (!best) throw new Error("No direct WETH/USDC quote was available.");
  return { ...best, block: BigInt(block) };
}
