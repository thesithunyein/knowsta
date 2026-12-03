# Knowsta

Knowsta compares how a collateralized loan would have behaved during a historical selloff, with and without a capped repayment. It supports BTC, ETH and SOL collateral against fixed USD debt. Position parameters stay in browser memory, and market requests contain only the selected asset and date range.

## Run locally

Serve this directory with any static server, for example `python -m http.server 8000`. Open `http://localhost:8000`. No build step, account, API key or wallet is required. Use `node --test` to check the replay rules.

## Replay method

- Fetch 7, 30 or 90 complete UTC daily candles from Coinbase Exchange. Choose the latest complete day or a historical end date. Check that the returned range has no missing days.
- Calculate health factor as collateral units × collateral price × liquidation threshold ÷ remaining debt. A value below 1.0 marks a liquidation breach in this model.
- A close at or below the configurable trigger schedules a one-time repayment at the next opening price, provided the position is still above or at 1.0 at the open. The policy aims for the configurable target health factor and honors the user’s spending cap. The defaults are 1.15 and 1.20. The baseline assumes the loan receives no repayment.
- Once either replay crosses below 1.0, stop projecting that path. Export the candles, inputs, decisions and modeled low health factors as CSV.

The app is a read-only stress test. Exchange prices can differ from lender oracle prices. The calculation assumes a single volatile collateral asset, fixed USD debt and threshold, and excludes interest, fees, execution delay beyond the modeled next open, slippage and subsequent liquidation activity.

## Deployment

GitHub Pages serves the root of `main` directly. Paths are relative so the site works on a GitHub Pages project URL or a custom domain. Bump the version on changed CSS and script URLs for each release so cached assets continue to match the page markup.

## Sources and design

The light theme uses paper, sage and charcoal with native serif headings and original SVG art. Webflow’s [Opulence](https://webflow.com/templates/html/opulence-blog-website-template) and [Keel](https://webflow.com/templates/html/keel-website-template) informed typography and spacing. Lera Tkacheva’s [fintech dashboard](https://dribbble.com/shots/27168416-Modern-Fintech-App-Dashboard-Clean-Minimal-UI) informed chart and control hierarchy.

The public price source is the [Coinbase Exchange candles endpoint](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles). The [Aave health factor documentation](https://aave.com/help/borrowing/liquidations) describes the underlying threshold concept.

The hosted [replay guide](https://thesithunyein.github.io/knowsta/docs/) covers the input fields, chart, exports and limits. Workflow and navigation icons are official SVGs from [Lucide 0.468.0](https://github.com/lucide-icons/lucide/tree/0.468.0/icons), with the [upstream license](assets/icons/LICENSE) checked in alongside them.
