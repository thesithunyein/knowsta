# Security policy

## Supported scope

- **Current public app:** the production site at `knowsta.vercel.app` and the current `main` branch.
- **Hedera testnet:** the separate `hedera-testnet` branch, its published contract and agent, and the receipt verification path.

The public app makes read-only market, position, and quote requests. The Hedera contract and delegated agent are for testnet. For vulnerabilities in an upstream protocol or provider, report them to its maintainers and tell Knowsta if the public app or its users are affected.

## Report privately

Use [Report a vulnerability](https://github.com/thesithunyein/knowsta/security/advisories/new) in the Knowsta repository. Include the affected route, commit or contract address, the conditions that reproduce the issue, expected and actual behavior, and the impact. A redacted transaction hash or error message can help.

Keep credentials, private keys, keystores, and borrower data out of the report. Use a local environment or testnet positions you control when verifying a finding. Give the maintainer time to investigate before discussing the details publicly.
