RIGHTFUL HTML — first development draft
Extract into a new HTML folder. In PowerShell, cd into that folder and run:
  py -m http.server 8000
Open http://localhost:8000
Internet access required for ethers CDN, RPCs and optional Reown.

Test an address with known Rights: 0xed543dff42971c314a94a39ee87197505e856bab
Test a provisional candidate: 0x3ec77124744ecb109c2aa155db1635c21eeb5d36
Test an unregistered address: 0x0000000000000000000000000000000000000001

config.js: production registry addresses, fork hash copied from MBSTAC, empty token and Reown project ID. Set your own public Reown ID and allowed origins for localhost and rightful.cc. Browser injected wallet works without Reown. No private keys required. WalletConnect module adapted from MBSTAC; mobile handshake retained but not tested here. Disconnect for injected wallets is local only. Wallet network must already be the verified Community fork for token import; chain ID alone is insufficient.
rpcs.csv: Community candidates from MBSTAC plus aggregator. Only East explorer enabled, others omitted from explorer fields due to prior unreliable status. Simple unquoted CSV fields; no embedded commas. Explorer validation checks token balance when token configured, not historical entitlement. RPC endpoints and browser CORS not live tested.
No minting, sponsorship backend, or production token configured. Add-token feature uses wallet_watchAsset and may not be supported by all wallets. No final logo supplied; text branding used. Primary and PER ABI copied from earlier test readers. Unlocked primary records explicitly marked preliminary. This is not a production security review.

Update: Historical Entitlement narrative is visible before lookup. Summary shows purchased allocation excluding bonus, claimed BDAG and RTFL entitlement (not minted balance); bonus remains separately visible. Documentation section awaits actual whitepaper and repository URL. Recommended authoritative source: WHITEPAPER.md, with HTML reading view and Markdown download.

Mint UI preview: Mint Some is default; Mint All uses exact remaining Rights from the configured production minter. The production token and minter addresses are blank. Submission is deliberately disabled until production contract identity and sponsored mint service are verified. No transaction is sent by this build.
