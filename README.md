# Knowsta

Knowsta compares how a collateralized loan would have behaved during a historical selloff, with and without a capped repayment. It supports BTC, ETH and SOL collateral against fixed USD debt. Position parameters stay in browser memory, and market requests contain only the selected asset and date range.

## Run locally

Serve this directory with any static server, for example `python -m http.server 8000`. Open `http://localhost:8000`. No build step, account, API key or wallet is required. Use `node --test` to check the replay rules.

## Replay method

- Read an Aave V3 Ethereum position with WETH collateral and one USDC, USDT, or DAI borrow. The browser sends read-only calls to PublicNode and imports collateral units, USD debt, and the effective threshold from one Ethereum block. [Aave pool and account data](https://aave.com/docs/aave-v3/smart-contracts/pool) · [Aave Ethereum address book](https://github.com/aave-dao/aave-address-book/blob/main/src/AaveV3Ethereum.sol)
- Fetch 7, 30 or 90 complete UTC daily candles from Coinbase Exchange. Choose the latest complete day or a historical end date. Check that the returned range has no missing days.
- Calculate health factor as collateral units × collateral price × liquidation threshold ÷ remaining debt. A value below 1.0 marks a liquidation breach in this model.
- A close at or below the configurable trigger schedules a one-time repayment at the next opening price, provided the position is still above or at 1.0 at the open. The policy aims for the configurable target health factor and honors the user’s spending cap. The defaults are 1.15 and 1.20. The baseline assumes the loan receives no repayment.
- Optionally compare a second repayment plan on the same loan and dates. Each path stops once it crosses below 1.0. The CSV includes the market data, inputs and outcomes for the paths shown.
- For a plan that repaid and still crossed the threshold, estimate the one-time payment that would have kept health at or above 1.0 through the same dates. The estimate uses later prices in hindsight.

The app is a read-only stress test. Exchange prices can differ from lender oracle prices. The calculation assumes a single volatile collateral asset, fixed USD debt and threshold, and excludes interest, fees, execution delay beyond the modeled next open, slippage and subsequent liquidation activity.

## Deployment

GitHub Pages serves the root of `main` directly. Paths are relative so the site works on a GitHub Pages project URL or a custom domain. Bump the version on changed CSS and script URLs for each release so cached assets continue to match the page markup.

The home page shows current ETH/USD, BTC/USD and SOL/USD market prices with seven-day charts. `/app/` contains the loan replay and compact market bar. Quotes use Coinbase Exchange's [ticker](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-ticker) and [statistics](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-stats) and refresh about once a minute while the page is visible. Historical replay uses completed daily candles.

## Sources and design

The monochrome theme uses Geist, Halant, and Libre Caslon Text, self-hosted with their font licenses in `assets/fonts/`. The [Althor reference](https://templates.webflow.com/html/althor-website-template) informed the typography and supplies the linked cloud, database, cube, and lightning icons. Knowsta’s mark and relief artwork are original SVGs.

The public price source is the [Coinbase Exchange candles endpoint](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles). The [Aave health factor documentation](https://aave.com/help/borrowing/liquidations) describes the underlying threshold concept.

The hosted [replay guide](https://thesithunyein.github.io/knowsta/docs/) covers the input fields, chart, exports and limits. Workflow and navigation icons are official SVGs from [Lucide 0.468.0](https://github.com/lucide-icons/lucide/tree/0.468.0/icons), with the [upstream license](assets/icons/LICENSE) checked in alongside them.
