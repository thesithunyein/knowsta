# Uniswap developer feedback

**Event:** ETHGlobal Agentic Markets 2026
**Project:** [Knowsta](https://knowsta.vercel.app/app/)

## What we built

Knowsta compares repayment plans against historical market prices. After a replay, a borrower can select a plan with a modeled repayment and ask how much WETH it would take to buy the equivalent amount in USDC today.

The browser calls `quoteExactOutputSingle` on Ethereum mainnet QuoterV2 using `eth_call`. It checks the direct WETH/USDC pools at the 0.01%, 0.05%, 0.30%, and 1.00% fee tiers at the same block. If a tier reverts, Knowsta can still use the successful responses. It shows the lowest WETH input returned, the selected pool fee, and a link to the Ethereum block. This is a read-only pool quote and excludes network gas.

The reproducible replay gives two USDC targets, **164.95 USDC** and **457.73 USDC**. The app sends them as `164950000` and `457730000` base units. The WETH input and selected tier can change with the block.

[Reproduce both quotes](README.md#verify-the-uniswap-integration) · [Source integration](uniswap.mjs#L11) · [Replay UI](app.mjs#L338) · [Uniswap v3 Ethereum deployments](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-ethereum-deployments)

## What worked

The mainnet deployment table gave us the QuoterV2 address, and the Solidity interface documented the exact-output tuple and return values. We could run the same call locally and in the browser using the Ethereum RPC helper already in Knowsta.

## What would improve the integration

- Add a browser JSON-RPC example for `quoteExactOutputSingle` alongside the SDK example. Show the tuple field order, a six-decimal USDC output amount, and how a zero `sqrtPriceLimitX96` affects the exact-output fill check. Link to the deployed QuoterV2 interface from the same example.
- Show how to read the block number once, pass it to each fee-tier call, and handle per-tier reverts without discarding successful quotes. This would make the direct-pool comparison easier to reproduce.
- Label the gas field in the response example and explain how a pool quote differs from an executable route and the total cost of submitting a swap. That would help us show borrowers which costs our estimate covers.
