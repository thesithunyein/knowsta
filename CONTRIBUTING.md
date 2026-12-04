# Contributing to Knowsta

Open a [GitHub issue](https://github.com/thesithunyein/knowsta/issues/new) for a reproducible bug or a proposal. For potential vulnerabilities, use the [private reporting process](SECURITY.md). The [Code of Conduct](CODE_OF_CONDUCT.md) applies to issues and pull requests.

## Run the project

Use Node.js 22 or newer. The site is static and runs from any HTTP server. With Python 3 installed, serve the repository root:

```sh
node --test
python -m http.server 8000
```

Check `/app/` for the replay, `/docs/` for the guide, and `/hedera/` for the proof. The replay uses live market data unless a test supplies fixtures. Use a public example or synthetic position in reports and screenshots.

## Send a pull request

- Describe the borrower problem or failure you addressed, how you reproduced it, and what you verified.
- Keep the change focused. Add a targeted test when behavior changes and existing coverage would miss the regression.
- Run `node --test`. For a UI change, verify the affected path with keyboard navigation and at a narrow viewport.
- Keep replay assumptions, quote sourcing, and data handling consistent with the guide. Update asset URL versions when their contents change.
- For Hedera agent or contract changes, use the [testnet branch instructions](https://github.com/thesithunyein/knowsta/tree/hedera-testnet/hedera). Keep local keystores, passwords, and build output outside the submission.

By contributing to `main`, you agree to license your contribution under the repository's [MIT License](LICENSE). Keep attribution for any third-party code or assets you add.
