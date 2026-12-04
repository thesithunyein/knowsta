# Knowsta on Hedera testnet

This branch adds a separate testnet lending market and a repayment agent. The existing Knowsta website remains the read-only replay tool. The testnet market uses locked test HBAR, locally issued non-transferable test credits, and an operator-set test price. The scenario uses synthetic prices and has no mainnet path or real borrower's funds. Bonzo's newer public testnet pool reported it was paused when checked. The older pool's USDC oracle rejected the quote, so Knowsta uses its own test market for this run.

## Verified Hedera testnet run

On December 4, 2026, SmolLM2-135M-Instruct ran locally using llama.cpp and chose **REPAY** on a live Hedera testnet position. The delegated agent repaid **0.04 test credits**. The contract recorded health rising from **1.10** to **1.2222** and the remaining cap falling from **0.06** to **0.02**. After a second synthetic price change, the next payment needed **0.04**. The agent refused it. A public relay call independently returned the contract's `CapExceeded()` error without broadcasting a transaction.

- [Deployed market](https://hashscan.io/testnet/contract/0.0.11726735)
- [Confirmed repayment](https://hashscan.io/testnet/transaction/0xbc88be2aca24cdd0d62cf570d4027921f64e6f318e2bbab5c7980dee0ccfd95e)
- [Second price update](https://hashscan.io/testnet/transaction/0xdbd3425c8c776f43990b3b63f1bf96308b409ca5595da0c5654b023cbfbb7eef)
- [Hosted agent-signed proof](https://knowsta.vercel.app/hedera/repayment.json) and [repository copy](proof/repayment.json)

## What the agent does

The CLI reads a position at one block. It waits above the trigger and calculates the smallest cent-rounded payment that reaches the target. It rejects the proposal if the spend is above the borrower’s remaining cap, the authorization expired, or the position already crossed its threshold. For an admissible payment, the configured model chooses **REPAY** or **WAIT** based on current health, the effect of a further 5% drop, and the proposed share of the budget. The model cannot choose the amount, transaction arguments, account, or network.

The contract binds the approval to an agent address and expiry, decrements the cumulative cap, and rejects repeat job IDs and stale debt or collateral prices. A successful transaction emits the repayment amount and both health factors. The CLI checks the event against its job ID before reporting a confirmed result and writes the transaction hash and evidence to a local journal.

## Verify locally

Install Foundry and Node.js 22 or later. From the repository root, run:

```sh
forge test --root hedera
node --test
```

The separate local integration run used an Anvil chain and a model fixture. It reproduced the repayment and cap refusal before the Hedera run.

## Reproduce on Hedera testnet

Use separate funded ECDSA testnet accounts for the borrower and agent. Use encrypted Foundry keystores, with passwords kept in files outside the repository. The sample below uses Bash and the official HashIO testnet relay.

```sh
RPC=https://testnet.hashio.io/api
cast chain-id --rpc-url "$RPC" # Must return 296.
export BORROWER=0x...          # The public borrower address.
export AGENT=0x...             # The public agent address.
# Set BORROWER_KEYSTORE and BORROWER_PASSWORD_FILE to your local files.
BORROWER_ARGS=(--rpc-url "$RPC" --keystore "$BORROWER_KEYSTORE" --password-file "$BORROWER_PASSWORD_FILE")

forge create --root hedera src/KnowstaTestMarket.sol:KnowstaTestMarket "${BORROWER_ARGS[@]}" --broadcast
export MARKET=0x...            # The deployed market's address from Forge.

# The deployer also acts as the operator of the synthetic test price.
cast send "$MARKET" 'open(uint256)' 400000000000000000 --value 1000000000000000000 "${BORROWER_ARGS[@]}"
cast send "$MARKET" 'setBudget(address,uint256,uint256)' "$AGENT" 60000000000000000 "$(($(date +%s) + 3600))" "${BORROWER_ARGS[@]}"
cast send "$MARKET" 'setPrice(uint256)' 550000000000000000 "${BORROWER_ARGS[@]}"

node hedera/agent.mjs --market "$MARKET" --borrower "$BORROWER"
```

Configure `KNOWSTA_MODEL_URL` with a Chat Completions-compatible HTTPS endpoint or a loopback model server, and `KNOWSTA_MODEL_NAME` with its model name. Set `KNOWSTA_MODEL_API_KEY` locally if the provider requires it. The model receives only scaled position and policy numbers. Set `KNOWSTA_TESTNET_KEYSTORE` and `KNOWSTA_TESTNET_PASSWORD_FILE` to the **agent's** local files.

```sh
node hedera/agent.mjs --market "$MARKET" --borrower "$BORROWER" --execute --job repay-01
cast send "$MARKET" 'setPrice(uint256)' 480000000000000000 "${BORROWER_ARGS[@]}"
node hedera/agent.mjs --market "$MARKET" --borrower "$BORROWER"
```

If the model chooses repayment, the first command prints the HashScan transaction link and the health factors from its event. The second preview should then report an over-cap refusal. Review the transaction and on-chain job status before retrying an interrupted submission. The borrower can call `close()` to retire the remaining internal credits and release the test collateral.

## Submission status

- The public Hedera testnet deployment, live model decision, confirmed repayment, and over-cap refusal are verified.
- Hedera's profitability track additionally needs a verified external payment and a verified operating expense. The repayment transaction does not supply that evidence.
- The ENSv2 verifier is implemented. Qualification still requires a registered name with live records and a working discovery run. Uniswap remains pending.

## ENSv2 discovery

A client reads the agent address and `agent-endpoint[web]` record from the Sepolia Universal Resolver. It fetches the signed proof and verifies the Ethereum-compatible message signature against the address resolved from ENS. Set the address record to the signing agent, `0x67e23E6Ca720328aE23c3960da345BAD76bd81Af`, and set `agent-endpoint[web]` to the HTTPS URL of the signed proof. The registrar account can hold the name separately from the agent's signing account.

```sh
npm ci --prefix hedera/ens
node --test hedera/ens/verify.spec.mjs
node hedera/ens/verify.mjs <agent-name.eth>
```

[ETHGlobal prize requirements](https://ethglobal.com/events/agenticmarkets/prizes) · [Hedera Foundry guide](https://hedera.com/blog/how-to-set-up-foundry-to-test-smart-contracts-on-hedera/)
