# Project Redbird — Smart Contracts

**Rightful (RTFL)** · BlockDAG Community Network · Chain ID 1404

## Compiler settings

| Setting | Value |
| --- | --- |
| Language | Solidity |
| Compiler version | `v0.8.24+commit.e11b9ed9` |
| EVM version | `paris` |
| Optimization | Disabled |
| Optimizer runs | 200 (inactive when optimization is disabled) |
| Verification format | Solidity Standard JSON Input |

## Production contracts

All six production contracts have publicly verified Solidity source code on Blockscout: four exact matches and two partial matches. Both partial matches reproduce the deployed executable code in local compilation; only the original compiler metadata fingerprint remains unmatched. Both registries are permanently locked.

### EntitlementRegistry.sol

**Contract address:** `0x652Bd19C8DB52C22fdAb02a6b7C35c88369AE1b6`

**Status:** Verified — partial match. [View verified contract](https://explorer.east.bdag-us.org/address/0x652Bd19C8DB52C22fdAb02a6b7C35c88369AE1b6?tab=contract).

Permanently locked registry containing 103,446 verified historical BDAG allocation packages associated with 71,542 wallets.

### ProvisionalEntitlementRegistry.sol

**Contract address:** `0x6F7a737785fC009312fA5E78a22413Aeb4bE32a1`

**Status:** Verified — partial match. [View verified contract](https://explorer.east.bdag-us.org/address/0x6F7a737785fC009312fA5E78a22413Aeb4bE32a1?tab=contract).

Permanently locked registry containing 265 unresolved entitlement candidates requiring additional verification.

### Rightful.sol

**Contract address:** `0x5d767A32e1d9EBDf5a6C016c185b1931AAd392d2`

**Status:** Verified — exact match. [View verified contract](https://explorer.east.bdag-us.org/address/0x5d767A32e1d9EBDf5a6C016c185b1931AAd392d2?tab=contract).

ERC-20 utility token with a maximum supply of 150 billion RTFL. Independent issuance limits of 100 billion for Rights and 50 billion for conversion. Minting authorities are permanently locked.

### ProvisionalApproval.sol

**Contract address:** `0x4B63246A3265901bA534c746c54666DEA9bB8197`

**Status:** Verified — exact match. [View verified contract](https://explorer.east.bdag-us.org/address/0x4B63246A3265901bA534c746c54666DEA9bB8197?tab=contract).

Establishes provisional Rights through two-of-three signature authorization, evidence documentation and duplicate allocation protection. Dormant at launch.

### RightsMinter.sol

**Contract address:** `0x7c23cE8742Ec4E776C01Ed158a70047A6a157FDB`

**Status:** Verified — exact match. [View verified contract](https://explorer.east.bdag-us.org/address/0x7c23cE8742Ec4E776C01Ed158a70047A6a157FDB?tab=contract).

Supports direct and sponsored RTFL minting against verified historical and approved provisional Rights.

### ConversionGateway.sol

**Contract address:** `0x1408bA4778BC0E54D904de4A8DD2c2B06489C683`

**Status:** Verified — exact match. [View verified contract](https://explorer.east.bdag-us.org/address/0x1408bA4778BC0E54D904de4A8DD2c2B06489C683?tab=contract).

Enables one-way BDAG-to-RTFL conversion at a 1:1 ratio, subject to the conversion reserve limit. Dormant at launch.


## Testing contracts

### PRB1.sol

Early test token Project RedBird 1 for wallet/dapp dev

### TestTreasury.sol

**Status:** Test only — no production address.

Receives and records native BDAG during conversion testing. Not part of the production deployment.
