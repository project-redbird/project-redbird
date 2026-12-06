# Rightful sponsorship service

Separate Node.js relayer for production RightsMinter on Community chain 1404. No database or server-side claim authorization. The user signs EIP-712; the contract validates the signature through simulation and execution.

Render: root `signer`, build `npm ci`, start `npm start`, health `/health`. Set environment variables from `.env.example` directly in Render. Use a dedicated low-balance relayer wallet, never the activation authority. Keep sponsorship disabled until health and wallet address are verified. Set `SPONSOR_ENABLED=true` for testing. Set `sponsorUrl` in dApp config to the actual HTTPS service URL. Local frontend: `py -m http.server 8000`.

One transaction at a time, 500000 gas limit, configurable gas price cap and in-memory session budget. Budget resets on restart; use one instance and a low funded balance as the durable spending limit. No automatic retries; uncertain submissions halt service until operator checks chain and restarts. CORS is not authentication. Public endpoint remains susceptible to request flooding; add durable rate limiting before public launch. No live testing performed here.
