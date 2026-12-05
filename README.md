<p align="center">
  <a href="https://knowsta.vercel.app/"><img src="assets/knowsta-mark.png" width="88" height="88" alt="Knowsta logo" /></a>
</p>
<h1 align="center">Knowsta</h1>
<p align="center">Stress-test a DeFi loan and see what it would cost to fund a repayment.</p>
<p align="center">
  <a href="https://knowsta.vercel.app/app/"><img src="https://img.shields.io/badge/Live-Open%20Knowsta-2454dc?style=flat-square" alt="Open Knowsta" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-344054?style=flat-square" alt="MIT license" /></a>
  <a href="SECURITY.md"><img src="https://img.shields.io/badge/Security-Report%20privately-08765d?style=flat-square" alt="Security policy and private reporting" /></a>
</p>
<p align="center">
  <a href="https://knowsta.vercel.app/app/">Open the app</a> ·
  <a href="https://knowsta.vercel.app/docs/">Replay guide</a> ·
  <a href="https://knowsta.vercel.app/deck.pdf">Project deck</a>
</p>

[![Knowsta homepage showing an ETH price chart and the loan replay entry point](assets/knowsta-homepage.png)](https://knowsta.vercel.app/)

## The problem

A borrower with a loan backed by ETH has to decide how much to set aside before prices fall. Their lending dashboard shows how close they are to liquidation today. To choose a repayment budget, they still need to know when a payment would help, whether the budget would cover it, and how much ETH they would need to convert to fund it.

Knowsta compares repayment plans against the same historical selloff. In the example below, the **$300 cap** still leaves the loan crossing the liquidation line. The plan with a **$500 cap and a higher target health factor** stays above it in that replay. A live Uniswap quote shows how much WETH would buy the USDC needed for either modeled payment. [Reproduce the example](#verify-the-uniswap-integration)

## Run a replay

1. Open the [loan workspace](https://knowsta.vercel.app/app/). Enter the collateral asset and amount, outstanding USD debt, and lender's liquidation threshold. Manual entry supports BTC, ETH, and SOL.
2. To import a supported position, select **Import from Aave V3** and enter a public Ethereum address. The import supports one WETH collateral reserve and a single USDC, USDT, or DAI borrow on Ethereum mainnet. It reads the position and Aave health factor at one block.
3. Set a USD repayment cap and choose 7, 30, or 90 completed UTC days. The market preview follows the selected asset and date range. Use the **Daily close** slider to inspect prices and **Replay settings** to set a custom end date, trigger, or target.
4. Select **Run replay**. Optionally enable **Compare a second repayment plan**. Check the first breach, modeled payment, and lowest health factor. **Inspect a day** shows the chart values, and **Export CSV** saves the inputs and results.
5. If a plan has a positive modeled payment, select **Get Uniswap quote**. With two quotable plans, select the plan first. The card shows the USDC target, estimated WETH input, pool fee, and Ethereum block.

## Verify the Uniswap integration

1. Open the [live loan workspace](https://knowsta.vercel.app/app/). Enter **2 ETH** of collateral, **$2,800** of outstanding debt, and an **82%** liquidation threshold. Select **30 days** and set **End date (UTC)** to **December 3, 2026** under **Replay settings**.
2. Enable **Compare a second repayment plan** and enter the two policies below. Select **Run replay** and compare the lowest health factor and first liquidation breach.
3. Under **Quote this repayment**, select each plan and click **Get Uniswap quote**. Match the quoted USDC output to that plan's modeled repayment. Check the WETH input, pool fee, and Ethereum block shown with each quote. These values can change with pool state. The quote reads Ethereum mainnet and requires no wallet connection or signature.

| Plan | Cap | Repay trigger | Target health | Modeled repayment | Lowest health | Result |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| A | $300 | 1.15 | 1.20 | $164.95 | 0.98 | Breached |
| B | $500 | 1.15 | 1.35 | $457.73 | 1.03 | Stayed above 1.00 |

The replay estimates what would have happened on historical Coinbase prices. The Uniswap quote estimates what it would cost to buy that repayment amount in USDC when you request the quote. The flow leaves the wallet and loan untouched.

[Uniswap implementation](uniswap.mjs) · [Quote UI](app.mjs#L322) · [QuoterV2 on Etherscan](https://etherscan.io/address/0x61fFE014bA17989E743c5F6cB21bF9697530B21e#code) · [Developer feedback](FEEDBACK.md)

## How it works

![Manual loan details or Aave V3 and Coinbase price history feed a browser replay. Compare the outcomes, then select a modeled repayment to get a live Uniswap v3 quote.](assets/repayment-workflow.svg)

- **Historical replay.** Health factor = collateral units × USD price × liquidation threshold ÷ remaining USD debt. The baseline keeps its starting debt. Each plan schedules one repayment after a trigger is reached at the daily close. The next day's opening health must be at least 1.00 for the modeled repayment to occur. The repayment aims for the target within the cap, and the path stops at its first breach. [Replay engine](replay.mjs#L110)
- **Funding quote.** The browser calls Ethereum mainnet [Uniswap v3 QuoterV2](https://etherscan.io/address/0x61fFE014bA17989E743c5F6cB21bF9697530B21e#code) through `eth_call`. It requests exact USDC output from the direct WETH/USDC fee tiers at a single block and displays the lowest WETH input returned. The quote excludes network gas. The public app is read-only. [Quoter integration](uniswap.mjs#L11) · [Results UI](app.mjs#L322) · [Developer feedback](FEEDBACK.md)
- **Data boundaries.** Coinbase receives the selected market and dates. PublicNode receives a public address when you request an Aave import and the quote call when you request a Uniswap estimate. Loan inputs and results stay in browser memory. The browser stores the appearance preference locally, and the CSV omits the imported address. [Data and privacy guide](https://knowsta.vercel.app/docs/#privacy)

The replay uses one collateral asset, fixed opening USD debt, and a fixed liquidation threshold. It excludes interest accrual, fees, slippage, and partial liquidations. Coinbase prices can differ from the lender's oracle. The hindsight estimate in the results uses later prices in the chosen window. The quote targets the USDC equivalent even when the imported debt is in another stablecoin.

## Hedera testnet evidence

The [Hedera walkthrough](https://knowsta.vercel.app/hedera/) describes a separate testnet market that uses an operator-set price and test credits. A delegated agent repaid **0.04 credits** and raised health from **1.10 to 1.22**. The borrower had authorized **0.06 credits**. When the next repayment needed **0.04** and only **0.02** remained, the agent declined. A read-only contract call returned `CapExceeded()`.

- [Confirmed repayment on HashScan](https://hashscan.io/testnet/transaction/0xbc88be2aca24cdd0d62cf570d4027921f64e6f318e2bbab5c7980dee0ccfd95e) · [Testnet contract](https://hashscan.io/testnet/contract/0.0.11726735)
- [Signed receipt](hedera/repayment.json) · [Signature verifier](https://github.com/thesithunyein/knowsta/blob/15733f344e28867680accf7c87e83652f4f04d03/hedera/ens/verify.mjs) · [Reproduction steps](https://github.com/thesithunyein/knowsta/blob/15733f344e28867680accf7c87e83652f4f04d03/hedera/README.md#reproduce-on-hedera-testnet)

Use the signature verifier to check who signed the receipt and HashScan to inspect the on-chain transaction. The test credits and debt are internal to the testnet contract.

## Develop and verify

Requires Node.js 22 or newer for tests and any static HTTP server to preview the site. The browser app has no build step. Python 3 is used in this example.

```sh
git clone https://github.com/thesithunyein/knowsta.git
cd knowsta
node --test
python -m http.server 8000
```

Open [localhost:8000](http://localhost:8000/) for the homepage, `/app/` for the loan workspace, `/docs/` for the guide, `/deck.pdf` for the project overview, and `/hedera/` for the signed receipt walkthrough. Live data needs internet access.

The automated tests cover UTC candle windows, replay rules and caps, plan comparison, Aave response handling, market quote parsing, and Uniswap exact-output calldata and fee-tier selection. For a live check, run the example above, inspect a chart day, request a quote, and confirm the block link appears. Verify file and source links on the published site after a release.

## Repository structure

```text
main
├── index.html             Landing page and live market chart
├── deck.pdf               Six-slide overview with a link to the live app
├── app/
│   └── index.html         Loan form, results, and quote panel
├── docs/
│   └── index.html         User guide and model limits
├── hedera/
│   ├── index.html         Testnet proof walkthrough
│   ├── proof.css          Walkthrough styles
│   ├── proof.mjs          Signed receipt display and cap consistency check
│   └── repayment.json     Agent-signed testnet receipt
├── app.mjs                Form state, chart, quote UI, and CSV export
├── replay.mjs             Candle validation and deterministic replay
├── markets.mjs            Coinbase quotes, history, and chart inspection
├── aave.mjs               Read-only Aave V3 position import and Ethereum RPC
├── uniswap.mjs            Exact-output Uniswap v3 quote
├── aave.test.mjs, markets.test.mjs, replay.test.mjs, uniswap.test.mjs
├── styles.css, theme.js   Shared UI and appearance preference
├── assets/                Knowsta artwork, token marks, icons, and local fonts
├── .nojekyll              GitHub Pages static publishing
└── README.md, FEEDBACK.md, CONTRIBUTING.md, CODE_OF_CONDUCT.md,
    SECURITY.md, LICENSE
```

The separate [`hedera-testnet` branch](https://github.com/thesithunyein/knowsta/tree/hedera-testnet/hedera) contains the repayment CLI in `agent.mjs`, the lending contract in `src/`, Foundry tests in `test/`, the signature verifier and tests in `ens/`, and the receipt in `proof/`.

### Deploy the static site

The [Vercel production site](https://knowsta.vercel.app/) uses the Build Output API. In a Vercel-linked staging directory, publish the root HTML, CSS, theme script, `deck.pdf`, five runtime modules (`app.mjs`, `aave.mjs`, `markets.mjs`, `replay.mjs`, and `uniswap.mjs`), `app/`, `docs/`, `assets/`, and the four public `hedera/` files listed above into `.vercel/output/static/`. Keep generated chain artifacts and local keystores outside that deployment.

Use a version 3 [Build Output API configuration](https://vercel.com/docs/build-output-api) with redirects from `/app`, `/docs`, and `/hedera` to their trailing-slash URLs, then route each directory URL to its `index.html`. Deploy with `vercel deploy --prebuilt --prod`. The [GitHub Pages mirror](https://thesithunyein.github.io/knowsta/) serves the same relative paths from `main`.

## Agentic Markets Continuity and AI use

The Uniswap Continuity entry focuses on the new funding quote. A borrower can take a modeled repayment from the replay and get an exact-output WETH/USDC quote using Uniswap v3 on Ethereum mainnet. [Reproduce the quote](#verify-the-uniswap-integration) · [Project deck](https://knowsta.vercel.app/deck.pdf) · [Uniswap developer feedback](FEEDBACK.md)

| Scope | Evidence |
| --- | --- |
| Before kickoff | The [pre-kickoff commit](https://github.com/thesithunyein/knowsta/commit/1896a4d93cfd9198b47e6a8c56391f52f2514a86) already contains the historical loan replay, configurable caps, and replay controls. |
| During the event | Added the [Uniswap funding quote](https://github.com/thesithunyein/knowsta/commit/c45da2bf0f208c8aca001dea46f7fd637d14476b), [Aave import](https://github.com/thesithunyein/knowsta/commit/816e1cbb03f91bd617c2e4f8fb70cfec8164b402), [two-policy comparison](https://github.com/thesithunyein/knowsta/commit/ab90a305c23df8a8604778ff16e82812018ab503), chart inspection, and the separate [Hedera testnet work](https://github.com/thesithunyein/knowsta/commit/15733f344e28867680accf7c87e83652f4f04d03). |
| Project direction | Sithu Nyein set the borrower workflow and prize scope, provided the visual references and interface feedback, and handled testnet funding and track clarification. |

### AI use and human contributions

Sithu chose the borrower problem, directed the replay and quote workflow, supplied visual references, and reviewed iterations on the live site. The commit links above show what changed during the event. The replay example and automated tests let reviewers check the behavior directly.

Codex assisted with implementation, testing, and documentation. GitHub Copilot provided a code review. The table records where that work appears in the repository.

| Area | AI involvement and files |
| --- | --- |
| Replay and site | Codex assisted with the replay engine, chart and form interactions, and site styling in `replay.mjs`, `app.mjs`, `markets.mjs`, the HTML pages, and `styles.css`. Sithu supplied visual references and directed revisions based on the live site. |
| Protocol reads | Codex assisted with `aave.mjs`, `uniswap.mjs`, and their tests. Sithu chose the borrower workflow and prioritized the Uniswap quote for the Continuity entry. |
| Hedera testnet | Codex assisted with the contract, CLI, tests, and public proof walkthrough. Sithu funded the testnet wallet and checked track eligibility with ETHGlobal. |
| Documentation and review | Codex assisted with `README.md`, `FEEDBACK.md`, the repository policies, `deck.pdf`, and the workflow diagram in `assets/repayment-workflow.svg`. Copilot reviewed `main` and the Hedera agent and contract. |

The public browser replay uses deterministic calculations. The separate testnet CLI used a local SmolLM2 model to choose **REPAY** or **WAIT** within the program's action and spending constraints. [ETHGlobal AI attribution guidance](https://ethglobal.com/events/agenticmarkets/info/details)

## Project policies and license

[Contributing](CONTRIBUTING.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Security policy](SECURITY.md) · [Report a vulnerability privately](https://github.com/thesithunyein/knowsta/security/advisories/new)

Knowsta's original code and documentation on `main` use the [MIT License](LICENSE). Third-party assets retain their own terms. The separate Hedera contract's source carries its own SPDX notice on `hedera-testnet`.

The site uses self-hosted [Geist](assets/fonts/geist-OFL.txt) and [Lucide 0.468.0](assets/icons/LICENSE). The asset marks come from [Ethereum](https://eth.tkn.eth.limo/assets/), [Bitcoin Design](https://bitcoin.design/guide/getting-started/visual-language/), and the [Solana Foundation](https://github.com/solana-foundation/solana-com/blob/main/apps/media/public/uploads/authors/solanaLogoMark.svg). The loan import and funding quote use marks from the [Aave brand kit](https://github.com/aave-dao/aave-brand-kit/blob/main/Logo/Logomark-purple.svg) and [Uniswap brand kit](https://github.com/Uniswap/brand-assets/blob/main/Uniswap%20Brand%20Assets/Uniswap_icon_pink.svg).
