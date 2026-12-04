# Uniswap developer feedback

**Event:** ETHGlobal Agentic Markets 2026
**Project:** [Knowsta](https://knowsta.vercel.app/app/)

## What we built

Knowsta estimates how much WETH a borrower would need to fund a modeled repayment in USDC. The browser reads Uniswap v3 QuoterV2 on Ethereum mainnet via `eth_call`. It requests the exact USDC output across four direct WETH/USDC fee tiers at one block and shows the lowest WETH input returned. The quote shows its block and pool fee. It does not create a swap or ask for wallet approval.

[Source integration](uniswap.mjs#L11) · [Replay UI](app.mjs#L336) · [Uniswap v3 Ethereum deployments](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-ethereum-deployments)

## What worked

The mainnet deployment table gave us the QuoterV2 address, and the Solidity interface documented the exact-output tuple and return values. We could run the same call locally and in the browser using the Ethereum RPC helper already in Knowsta.

## What would improve the integration

- Add a minimal browser JSON-RPC example for `quoteExactOutputSingle` alongside the SDK example. It should show the six-decimal USDC amount, tuple order, and a zero price limit, with a note about the exact-output fill check.
- Show how to query multiple pool fee tiers at a single block and handle individual reverts as a normal routing outcome. Explain the difference between a pool quote, an executable route, and total cost including gas.
- Link the deployed interface from the quote guide with one worked exact-output example. Most of the work here was cross-checking the interface, deployment address, and token units.
