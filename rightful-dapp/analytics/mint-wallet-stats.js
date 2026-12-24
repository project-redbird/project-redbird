'use strict';
// Only public RTFL contract mint recipients are stored in this checkpoint.
// This worker never receives visitor wallets, sessions, signatures or mint notifications.
const SEED = require('./rtfl_mint_seed.json');
const CHAIN_ID = 1404;
const TOKEN = '0x5d767a32e1d9ebdf5a6c016c185b1931aad392d2';
const FORK_BLOCK = 316002;
const FORK_HASH = '0xcd4d2568e9cba6725329e8cf6d96217ace7acb03d71d9b519c8b2560bb6bb781';
const RPCS = ['https://rpc.community.bdag-us.org', 'https://rpc.bdagexplorer.com'];
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const ZERO = '0x' + '0'.repeat(64);
const HASH = /^0x[0-9a-f]{64}$/i;
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const RANGE = 50000;
const CONFIRMATIONS = 60;
const LOCK_ID = 14040571;
const tag = n => '0x' + n.toString(16);

function uint(raw) {
  if (typeof raw !== 'string' || !/^0x[0-9a-f]+$/i.test(raw)) throw Error('Invalid RPC quantity');
  return BigInt(raw);
}
function number(raw) {
  const n = Number(uint(raw));
  if (!Number.isSafeInteger(n) || n < 0) throw Error('Invalid RPC block number');
  return n;
}
function amount(raw) {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) throw Error('Invalid checkpoint amount');
  return BigInt(raw);
}
function parse(data) {
  if (!data || data.version !== 1 || data.chain_id !== CHAIN_ID ||
      data.token?.toLowerCase() !== TOKEN || !Number.isSafeInteger(data.block_number) ||
      data.block_number < FORK_BLOCK || !HASH.test(data.block_hash) ||
      !Array.isArray(data.wallets) || !Number.isSafeInteger(data.mint_count) ||
      data.mint_count < 0 || data.wallets.some(w => typeof w !== 'string' ||
        !ADDRESS.test(w) || w.toLowerCase() === '0x' + '0'.repeat(40)))
    throw Error('Invalid RTFL checkpoint');
  const wallets = new Set(data.wallets.map(w => w.toLowerCase()));
  const minted = amount(data.minted_wei), burned = amount(data.burned_wei);
  if (wallets.size !== data.wallets.length || wallets.size > data.mint_count || burned > minted)
    throw Error('Invalid RTFL checkpoint totals');
  return { block: data.block_number, hash: data.block_hash.toLowerCase(), wallets,
    minted, burned, mintCount: data.mint_count };
}
function serial(state) {
  return { version: 1, chain_id: CHAIN_ID, token: TOKEN, block_number: state.block,
    block_hash: state.hash, wallets: [...state.wallets].sort(), minted_wei: String(state.minted),
    burned_wei: String(state.burned), mint_count: state.mintCount };
}
function extendsSeed(candidate, seed) {
  return candidate.block >= seed.block && candidate.minted >= seed.minted &&
    candidate.burned >= seed.burned && candidate.mintCount >= seed.mintCount &&
    [...seed.wallets].every(w => candidate.wallets.has(w)) &&
    (candidate.block !== seed.block ||
      (candidate.hash === seed.hash && candidate.minted === seed.minted &&
        candidate.burned === seed.burned && candidate.mintCount === seed.mintCount &&
        candidate.wallets.size === seed.wallets.size));
}
function makeRpc(url) {
  return async (method, params = []) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(method === 'eth_getLogs' ? 30000 : 15000) });
    if (!r.ok) throw Error('RPC HTTP ' + r.status);
    const j = await r.json();
    if (j.error || j.result === undefined) throw Error(j.error?.message || 'Missing RPC result');
    return j.result;
  };
}
async function verifyBlock(rpc, state) {
  const b = await rpc('eth_getBlockByNumber', [tag(state.block), false]);
  return !!b && number(b.number) === state.block && b.hash?.toLowerCase() === state.hash;
}
async function getLogs(rpc, first, last) {
  try {
    const logs = await rpc('eth_getLogs', [{ address: TOKEN, fromBlock: tag(first),
      toBlock: tag(last), topics: [TRANSFER] }]);
    if (!Array.isArray(logs)) throw Error('Invalid transfer logs');
    return logs;
  } catch (e) {
    // Retry only explicit range/size failures or large timed-out ranges.
    const rangeError = /(range|too many|response size|query returned more)/i.test(e.message || '');
    const slowRange = e.name === 'TimeoutError' && last - first + 1 > 12500;
    if (first >= last || (!rangeError && !slowRange)) throw e;
    const mid = Math.floor((first + last) / 2);
    return [...await getLogs(rpc, first, mid), ...await getLogs(rpc, mid + 1, last)];
  }
}
async function extend(rpc, base, end) {
  const tip = await rpc('eth_getBlockByNumber', [tag(end), false]);
  if (!tip || number(tip.number) !== end || !HASH.test(tip.hash)) throw Error('Invalid scan tip');
  const next = { block: end, hash: tip.hash.toLowerCase(), wallets: new Set(base.wallets),
    minted: base.minted, burned: base.burned, mintCount: base.mintCount };
  const seen = new Map();
  for (const log of await getLogs(rpc, base.block + 1, end)) {
    const n = number(log.blockNumber);
    const topics = Array.isArray(log.topics) ? log.topics.map(t => typeof t === 'string' ? t.toLowerCase() : '') : [];
    if (n <= base.block || n > end || log.removed || log.address?.toLowerCase() !== TOKEN ||
        topics.length !== 3 || topics[0] !== TRANSFER ||
        !HASH.test(topics[1]) || !HASH.test(topics[2]) ||
        !topics[1].startsWith('0x' + '0'.repeat(24)) || !topics[2].startsWith('0x' + '0'.repeat(24)) ||
        !HASH.test(log.data) || !HASH.test(log.transactionHash) || !HASH.test(log.blockHash))
      throw Error('Invalid RTFL transfer event');
    const key = log.transactionHash.toLowerCase() + ':' + number(log.logIndex);
    const fingerprint = [n, log.blockHash.toLowerCase(), ...topics, log.data.toLowerCase()].join(':');
    if (seen.has(key)) {
      if (seen.get(key) !== fingerprint) throw Error('Conflicting RTFL transfer event');
      continue;
    }
    seen.set(key, fingerprint);
    const value = uint(log.data);
    if (topics[1] === ZERO && topics[2] !== ZERO) {
      next.wallets.add('0x' + topics[2].slice(-40));
      next.minted += value;
      next.mintCount++;
    } else if (topics[2] === ZERO && topics[1] !== ZERO) {
      next.burned += value;
    }
  }
  const supply = uint(await rpc('eth_call', [{ to: TOKEN, data: '0x18160ddd' }, tag(end)]));
  if (next.minted - next.burned !== supply) throw Error('RTFL mint history does not match totalSupply');
  if (!await verifyBlock(rpc, base) || !await verifyBlock(rpc, next))
    throw Error('RTFL scan block changed; retry later');
  return next;
}

function createMintWalletStats(pool, { seedData = SEED, endpoints = RPCS, rpcFactory = makeRpc,
  now = Date.now, logger = console, maxChunks = 8 } = {}) {
  const seed = parse(seedData);
  let current = seed, updatedAt = seedData.block_timestamp_utc || null;
  let busy = false, timer = null;
  const snapshot = () => ({ wallet_count: current.wallets.size, block_number: current.block,
    checked_at: updatedAt });

  function useRow(row) {
    if (!row) return;
    const stored = parse(row.checkpoint);
    if (extendsSeed(stored, seed)) {
      current = stored;
      updatedAt = row.updated_at ? new Date(row.updated_at).toISOString() : null;
    }
  }
  async function read(db) {
    const r = await db.query('SELECT checkpoint, updated_at FROM rtfl_mint_checkpoint WHERE id = 1');
    try { useRow(r.rows[0]); } catch (_) { logger.warn('RTFL wallet checkpoint invalid; recovering from seed'); }
  }
  async function save(db, next) {
    const r = await db.query(
      'INSERT INTO rtfl_mint_checkpoint (id, checkpoint, updated_at) VALUES (1, $1::jsonb, NOW()) ' +
      'ON CONFLICT (id) DO UPDATE SET checkpoint=EXCLUDED.checkpoint, updated_at=EXCLUDED.updated_at RETURNING updated_at',
      [JSON.stringify(serial(next))]);
    current = next;
    updatedAt = new Date(r.rows[0].updated_at).toISOString();
  }
  async function at(db, rpc) {
    if (uint(await rpc('eth_chainId')) !== BigInt(CHAIN_ID)) throw Error('Wrong chain ID');
    if (!await verifyBlock(rpc, { block: FORK_BLOCK, hash: FORK_HASH })) throw Error('Wrong Community fork');
    const head = await rpc('eth_getBlockByNumber', ['latest', false]);
    const age = now() / 1000 - number(head.timestamp);
    if (age > 120 || age < -120) throw Error('RPC is behind or has an invalid timestamp');
    const end = Math.max(0, number(head.number) - CONFIRMATIONS);
    if (end < current.block) throw Error('RPC is behind the verified checkpoint');
    let base = current;
    if (!await verifyBlock(rpc, base)) {
      if (base.block === seed.block || !await verifyBlock(rpc, seed))
        throw Error('Packaged mint seed block changed; regenerate seed');
      // A reorg beyond the stored checkpoint requires replay from the trusted seed.
      base = seed;
    }
    // Bound each cycle and save each verified chunk so a slow/backlogged RPC
    // cannot force the next cycle to replay a large already-verified range.
    if (base.block === end) {
      const supply = uint(await rpc('eth_call', [{ to: TOKEN, data: '0x18160ddd' }, tag(end)]));
      if (base.minted - base.burned !== supply) throw Error('Checkpoint supply mismatch');
      await save(db, base);
      return;
    }
    for (let i = 0; i < maxChunks && base.block < end; i++) {
      const next = await extend(rpc, base, Math.min(base.block + RANGE, end));
      await save(db, next);
      base = next;
    }
  }
  async function refresh() {
    if (busy) return;
    busy = true;
    let client, locked = false, releaseError;
    try {
      client = await pool.connect();
      const r = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [LOCK_ID]);
      locked = r.rows[0].locked;
      // Another instance may be scanning during rolling deploys. Read the
      // last committed checkpoint, then yield instead of duplicating the work.
      await read(client);
      if (!locked) return;
      let lastError;
      for (const url of endpoints) {
        try { await at(client, rpcFactory(url)); return; }
        catch (err) {
          lastError = err;
          // Public RPC endpoint, no visitor data or raw RPC bodies in logs.
          logger.warn('RTFL wallet scan failed at ' + new URL(url).hostname + ': ' +
            (err?.name || 'Error'));
        }
      }
      if (lastError) throw lastError;
    } catch (err) {
      logger.warn('RTFL wallet count refresh unavailable: ' + (err?.code || err?.name || 'Error'));
    } finally {
      if (client) {
        if (locked) {
          try { await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]); }
          catch (err) { releaseError = err; }
        }
        client.release(releaseError);
      }
      busy = false;
    }
  }
  async function initialize() {
    // Load the persisted count before scanning, so requests need no RPC.
    try { await read(pool); } catch (err) {
      logger.warn('RTFL wallet checkpoint load unavailable: ' + (err?.code || err?.name || 'Error'));
    }
  }
  function start() {
    if (timer) return;
    void refresh();
    timer = setInterval(() => void refresh(), 60000);
    timer.unref?.();
  }
  function stop() { if (timer) clearInterval(timer); timer = null; }
  return { snapshot, initialize, refresh, start, stop };
}

module.exports = { createMintWalletStats, parse, serial, extend };
