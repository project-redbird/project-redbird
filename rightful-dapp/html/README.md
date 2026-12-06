# Rightful (RTFL) — Web dApp

Project Redbird | BlockDAG Community Network | Chain ID 1404

The Rightful dApp provides access to historical BDAG entitlements, provisional entitlement records and RTFL Rights-based minting functionality under development.


## Configuration

### config.js

Contains blockchain configuration, registry addresses, fork identification and wallet connectivity settings. Production token and RightsMinter addresses are configured.

For Reown, use a public project ID and configure the permitted origins for localhost and rightful.cc. Injected browser wallets can operate without Reown. No private keys belong in the frontend.

### rpcs.csv

Contains Community RPC candidates, including the aggregator. The development draft enables only the East explorer for explorer validation. CSV fields are unquoted and must not contain embedded commas.

Explorer token-balance validation is distinct from historical entitlement verification. RPC availability and browser CORS compatibility require testing.

## Wallet connectivity

WalletConnect functionality was adapted from MBaseStack (MBSTAC). 

The connected wallet must use the verified Community fork for token import. Chain ID alone is insufficient to distinguish the forks.

Token import uses `wallet_watchAsset`, which is not supported by every wallet.

## Historical entitlement

The historical entitlement narrative is displayed before address lookup. The development interface distinguishes purchased allocation excluding bonus, bonus allocation, claimed BDAG and RTFL entitlement. Entitlement is not the same as minted token balance.

The primary and provisional registries are now deployed and permanently locked.

## Rights-based minting

The development interface defaults to Mint Some. Mint All is intended to use the exact remaining Rights reported by the production RightsMinter.

The production contracts have been deployed. Frontend integration, production contract identity checks and minting acceptance testing remain necessary. Sponsored minting also requires a verified sponsorship service.

Direct minting is enabled for local acceptance testing. The connected wallet pays BDAG gas. Sponsored minting is not implemented. Verify production contract identity and complete acceptance testing before public deployment.

## Production contracts

See [Smart Contracts](../contracts/README.md) for contract descriptions and production addresses.

Provisional approval and BDAG-to-RTFL conversion are dormant at initial deployment.

## Documentation

- [Project Redbird whitepaper](redbird-whitepaper.html)
- [Project Redbird GitHub repository](https://github.com/project-redbird/project-redbird)

## Development status

This README updates the original HTML development notes to reflect production contract deployment. It does not certify that the current frontend configuration, wallet connectivity, RPC endpoints or transaction submission have passed acceptance testing. It is not a production security review.
