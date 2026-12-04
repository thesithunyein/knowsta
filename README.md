# Knowsta

Stress-test a DeFi loan against historical BTC, ETH, or SOL prices. Compare doing nothing with up to two one-time repayment plans to see how much each would have spent, when it would have paid, and whether it would have crossed the liquidation threshold.

[Live site](https://knowsta.vercel.app/) · [Open the app](https://knowsta.vercel.app/app/) · [Replay guide](https://knowsta.vercel.app/docs/)

## Run a replay

1. Open the [app](https://knowsta.vercel.app/app/). Enter the collateral asset and units, remaining debt in USD, and the lender's liquidation threshold.
2. If you have a supported Aave position, use **Import from Aave V3** to fill those fields. On Ethereum mainnet the importer supports one WETH collateral reserve and one USDC, USDT, or DAI borrow. Paste a public Ethereum address and select **Read position**. Knowsta reads the collateral, USD debt estimate, and effective liquidation threshold at one Ethereum block. It also displays Aave's health factor at that block.
3. Set how much you would spend on one repayment and choose 7, 30, or 90 completed UTC days. Use **Replay settings** to select an earlier end date or change the health-factor trigger and target.
4. Select **Run replay**. Add a second plan to compare a different cap, trigger, or target on the same loan and price history.
5. Review the daily health chart, repayment and breach dates, and summary for each path. Use **Export CSV** to save the inputs, daily prices, and modeled outcomes.

Manual entry is available if the import is unsupported or the Ethereum provider is unavailable. The repayment cap is always your input.

## How the replay works

Knowsta calculates health factor as collateral units × USD price × liquidation threshold ÷ remaining USD debt. A health factor below 1.00 counts as a modeled liquidation breach.

- The baseline keeps the starting debt. Each repayment plan schedules one repayment when the daily close reaches or falls below its trigger.
- Repayment is evaluated at the next daily open, provided health is still at least 1.00. It aims for the target health factor within the spending cap. The default trigger is 1.15 and the default target is 1.20.
- The chart shows each path's daily minimum health factor. A path stops at the first breach. The replay requires a complete run of daily candles and reports a gap if the provider returns incomplete history.
- If a plan repays and later breaches the threshold, the results estimate what a larger payment on that same day would have needed to be. The explanation shows whether the spending cap was too low or the plan's target led it to repay less than the cap allowed. This estimate uses prices from later in the replay.

The simulation applies today's entered or imported position to a historical price window. It uses one collateral asset, fixed opening USD debt, and a fixed liquidation threshold. It excludes debt accrual, fees, slippage, and partial liquidation. Coinbase Exchange prices can differ from lender oracle prices. Repayments are simulated in the browser.

## Quote a repayment with Uniswap

Open the [loan workspace](https://knowsta.vercel.app/app/). For a reproducible repayment, enter **2 ETH**, **$2,800 debt**, an **82% liquidation threshold**, a **$300 cap**, and a **30-day** lookback ending **2026-12-03 UTC** under Replay settings. Run the replay, then select **Get Uniswap quote**. The replay amount is historical and the quote uses the latest available Ethereum block.

The Continuity submission extends the pre-kickoff replay tool with a read-only funding quote. It calls the deployed [Uniswap v3 QuoterV2 on Ethereum mainnet](https://etherscan.io/address/0x61fFE014bA17989E743c5F6cB21bF9697530B21e#code) using [exact-output calldata and pool selection](uniswap.mjs#L11). The [result integration](app.mjs#L322) offers the positive repayment amounts from the current replay. The quote estimates the WETH input for a USDC equivalent. It excludes network gas and does not move funds.

[Uniswap developer feedback](FEEDBACK.md) · [Uniswap Ethereum deployment reference](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-ethereum-deployments)

## Hedera repayment proof

The [proof walkthrough](https://knowsta.vercel.app/hedera/) follows an authorized repayment from the borrower’s original cap to the contract’s refusal of a second payment. The browser app simulates USD repayment plans. The separate Hedera testnet market uses test credits and an operator-set price. In that market, the borrower authorizes a specific agent and the contract tracks its remaining budget.

The replay existed before kickoff. The event work added the testnet lending contract, the model-assisted repayment agent, and the signed receipt. Reproduce the transaction and cap check using the [Hedera setup instructions](https://github.com/thesithunyein/knowsta/blob/hedera-testnet/hedera/README.md). Review the [confirmed transaction](https://hashscan.io/testnet/transaction/0xbc88be2aca24cdd0d62cf570d4027921f64e6f318e2bbab5c7980dee0ccfd95e) or download the [signed receipt](hedera/repayment.json).

## Data and privacy

- **Market prices.** Choose ETH/USD, BTC/USD, or SOL/USD on the homepage to see its latest quote, 24-hour change, and seven completed daily closes. In the app, the price preview follows the selected collateral asset and lookback until you run a replay. The homepage quote refreshes about once a minute while the page is visible. [Ticker](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-ticker) · [24-hour statistics](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-stats) · [Candles](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles)
- **Aave import.** The browser sends the public address to PublicNode's Ethereum RPC when you request an import. Reads use `eth_blockNumber` and `eth_call`. The app requires no account, wallet connection, signing, or API keys. [Aave Pool reference](https://aave.com/docs/aave-v3/smart-contracts/pool) · [Aave Ethereum address book](https://github.com/aave-dao/aave-address-book/blob/main/src/AaveV3Ethereum.sol)
- **Loan details.** Inputs and results stay in browser memory. Coinbase requests carry market identifiers and, for historical candles, the requested dates. The browser saves the light or dark appearance preference locally. The locally generated CSV includes loan amounts and settings. It omits the imported wallet address.

## Develop locally

Knowsta uses plain HTML, CSS, and JavaScript modules. Run any static HTTP server from the repository root. For example, with Python 3 installed:

```sh
git clone https://github.com/thesithunyein/knowsta.git
cd knowsta
python -m http.server 8000
```

Open <http://localhost:8000/>. Visit `/app/` for the loan workspace and `/docs/` for the replay guide. The pages load directly with no dependency installation or build step. Live market data and Aave import require internet access.

Run the automated tests with Node.js 22 or newer from the repository root:

```sh
node --test
```

The tests cover quote parsing, historical candles and replay calculations, and Aave response handling using fixtures.

| Path | What it contains |
| --- | --- |
| `index.html` | Homepage, market board, workflow, and FAQ |
| `app/index.html`, `app.mjs` | Loan form, comparison chart, and CSV export |
| `docs/index.html` | User guide, inputs, results, and data limits |
| `replay.mjs` | Candle validation, repayment simulation, and comparison |
| `aave.mjs` | Read-only Aave position import |
| `markets.mjs` | Coinbase quotes and price charts for the homepage and app |
| `styles.css`, `theme.js`, `assets/` | Shared design, appearance switch, local fonts, icons, and illustrations |

## Deploy

**Vercel production.** The [production site](https://knowsta.vercel.app/) uses a prebuilt static deployment. In a Vercel-linked staging directory, copy `index.html`, `styles.css`, `theme.js`, the four runtime `.mjs` files, and the `app/`, `docs/`, and `assets/` directories into `.vercel/output/static/`. Write this routing configuration to `.vercel/output/config.json`. [Vercel Build Output API](https://vercel.com/docs/build-output-api)

```json
{
  "version": 3,
  "routes": [
    { "src": "^/app$", "status": 308, "headers": { "Location": "/app/" } },
    { "src": "^/docs$", "status": 308, "headers": { "Location": "/docs/" } },
    { "src": "^/$", "dest": "/index.html" },
    { "src": "^/app/$", "dest": "/app/index.html" },
    { "src": "^/docs/$", "dest": "/docs/index.html" },
    { "handle": "filesystem" }
  ]
}
```

From the staging directory, run `vercel deploy --prebuilt --prod` with the Vercel CLI. The trailing slashes keep relative asset links working on the app and docs routes.

**GitHub Pages.** The [Pages mirror](https://thesithunyein.github.io/knowsta/) serves the root of `main` with `.nojekyll`. Relative paths let it run under the repository URL.

For website releases, update the versions in any changed CSS, script, or module URLs so cached assets match the new markup. Verify the homepage, app, and docs on the deployed host.

## Design credits

Knowsta uses a black K logo, a paper grid background, and self-hosted Geist typography. The [Geist font license](assets/fonts/geist-OFL.txt) is included. Local interface icons are from [Lucide 0.468.0](https://github.com/lucide-icons/lucide/tree/0.468.0/icons) under its [included license](assets/icons/LICENSE). The market icons use published artwork from [Ethereum](https://eth.tkn.eth.limo/assets/), [Bitcoin Design](https://bitcoin.design/guide/getting-started/visual-language/), and [Solana](https://github.com/solana-foundation/solana-com/blob/main/apps/media/public/uploads/authors/solanaLogoMark.svg). The [Althor template](https://templates.webflow.com/html/althor-website-template) supplies the linked cloud, database, cube, and lightning illustrations.
