#!/usr/bin/env python3
"""
BlockDAG vesting allocation/claim scanner.

Discovers claimant wallets independently from Claim event logs on the three
known vesting contracts, decodes the allocation package carried in each claim
transaction, deduplicates allocation packages, and sums Claim-event amounts.

Default RPC: https://rpc.community.bdag-us.org
Expected chain ID: 1404 (0x57c)

Outputs:
  bdag_wallet_summary.csv
  bdag_allocation_packages.csv
  bdag_claim_transactions.csv
  bdag_scan_totals.txt
  bdag_scan_checkpoint.json (human-readable progress)
  bdag_scan_checkpoint.sqlite3 (durable resume database)
"""

import csv, json, sys, time, sqlite3, urllib.request, urllib.error
from collections import defaultdict
from pathlib import Path

RPC = sys.argv[1] if len(sys.argv) > 1 else "https://rpc.community.bdag-us.org"
EXPECTED_CHAIN_ID = "0x57c"

VESTING = [
    ("Vesting 1", "0xc99D6778be60F095F2f24283771fFeAd94ebD53d"),
    ("Vesting 2", "0xc413AF6162635D2bA9175D236Fc3c2D0DE8787Fe"),
    ("Vesting 3", "0x04dCF6A45e169020eD4Ae78A3B627c5AADa35355"),
]
CLAIM_TOPIC = "0x987d620f307ff6b94d58743cb7a7509f24071586a77759b77c2d4e29f75a2f9a"
FORWARDER_SELECTOR = "0xdf905caf"
LEGACY_SELECTOR = "0x6c41409b"
V3_SELECTOR = "0x08fe119a"

CHECKPOINT = Path("bdag_scan_checkpoint.json")
CHECKPOINT_DB = Path("bdag_scan_checkpoint.sqlite3")
SUMMARY_CSV = Path("bdag_wallet_summary.csv")
PACKAGES_CSV = Path("bdag_allocation_packages.csv")
CLAIMS_CSV = Path("bdag_claim_transactions.csv")
TOTALS_TXT = Path("bdag_scan_totals.txt")

_rpc_id = 0

def rpc(method, params, attempts=6, timeout=45):
    global _rpc_id
    last = None
    for attempt in range(attempts):
        _rpc_id += 1
        body = json.dumps({"jsonrpc":"2.0","id":_rpc_id,"method":method,"params":params}).encode()
        req = urllib.request.Request(
            RPC,
            data=body,
            headers={
                "Content-Type": "application/json",
                "Accept": "*/*",
                "User-Agent": "curl/8.10.1",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                obj = json.loads(r.read().decode())
            if obj.get("error"):
                raise RuntimeError(obj["error"].get("message", str(obj["error"])))
            return obj.get("result")
        except Exception as e:
            last = e
            if attempt + 1 < attempts:
                time.sleep(min(8, 0.75 * (2 ** attempt)))
    raise RuntimeError(f"{method} failed after {attempts} attempts: {last}")

def strip0x(s): return str(s or "").removeprefix("0x")
def word(hexstr, byte_offset):
    s = strip0x(hexstr)
    i = byte_offset * 2
    w = s[i:i+64]
    return w if len(w) == 64 else None
def w_int(w): return int(w, 16) if w else None
def w_addr(w): return "0x" + w[-40:] if w else None

def read_dynamic_bytes(full_hex, base_byte_offset, relative_offset):
    s = strip0x(full_hex)
    start = base_byte_offset + relative_offset
    lw = word(s, start)
    if not lw: return None
    n = int(lw, 16)
    data_start = (start + 32) * 2
    return "0x" + s[data_start:data_start+n*2]

def decode_forwarder_inner(tx_input):
    data = str(tx_input or "0x")
    if data[:10].lower() != FORWARDER_SELECTOR:
        return None
    s = strip0x(data)
    outer = word(s, 4)
    if not outer: return None
    tuple_start = 4 + int(outer, 16)
    to_w = word(s, tuple_start + 32)
    data_off_w = word(s, tuple_start + 160)
    if not to_w or not data_off_w: return None
    inner = read_dynamic_bytes(s, tuple_start, int(data_off_w, 16))
    if not inner: return None
    return w_addr(to_w).lower(), inner

def decode_package(tx_input, expected_contract):
    data = str(tx_input or "0x")
    fwd = decode_forwarder_inner(data)
    if fwd:
        to_addr, data = fwd
        if to_addr != expected_contract.lower():
            return None
    selector = data[:10].lower()
    args = strip0x(data[10:])
    def arg(i):
        w = args[i*64:(i+1)*64]
        return int(w,16) if len(w)==64 else None
    if selector == V3_SELECTOR:
        batch = arg(0)
        alloc = [arg(1), arg(2), arg(3)]
        if batch is None or any(x is None for x in alloc): return None
        key = f"v3|{expected_contract.lower()}|{batch}|" + "|".join(map(str,alloc))
        return {"kind":"v3","batch":batch,"alloc":alloc,"key":key}
    if selector == LEGACY_SELECTOR:
        alloc = [arg(0), arg(1), arg(2)]
        if any(x is None for x in alloc): return None
        key = f"legacy|{expected_contract.lower()}|" + "|".join(map(str,alloc))
        return {"kind":"legacy","batch":None,"alloc":alloc,"key":key}
    return None

def decode_claim_log(log):
    d = strip0x(log.get("data",""))
    if len(d) < 128: return None
    return {
        "claim_index": int(d[:64],16),
        "amount": int(d[64:128],16),
        "block": int(log["blockNumber"],16),
        "tx": log["transactionHash"].lower(),
        "log_index": int(log["logIndex"],16),
        "wallet": "0x" + strip0x(log["topics"][1])[-40:],
    }

def bdag_str(wei):
    sign = "-" if wei < 0 else ""
    wei = abs(int(wei))
    whole, frac = divmod(wei, 10**18)
    frac_s = f"{frac:018d}".rstrip("0")
    return sign + f"{whole}" + (("." + frac_s) if frac_s else "")

def get_logs_adaptive(address, start, end, initial_chunk=250000):
    """Yield logs, shrinking block range automatically if RPC rejects a large query."""
    cur = start
    chunk = initial_chunk
    while cur <= end:
        hi = min(end, cur + chunk - 1)
        try:
            logs = rpc("eth_getLogs", [{
                "address": address,
                "fromBlock": hex(cur),
                "toBlock": hex(hi),
                "topics": [CLAIM_TOPIC]
            }])
            for x in logs or []:
                yield x
            print(f"  blocks {cur:,}-{hi:,}: {len(logs or []):,} logs")
            cur = hi + 1
            if chunk < initial_chunk:
                chunk = min(initial_chunk, chunk * 2)
        except Exception as e:
            if chunk <= 1000:
                raise
            chunk = max(1000, chunk // 2)
            print(f"  range rejected; reducing chunk to {chunk:,} blocks ({e})")

def save_checkpoint(state):
    CHECKPOINT.write_text(json.dumps(state, indent=2))

def main():
    print("RPC:", RPC, flush=True)
    chain = rpc("eth_chainId", [])
    if chain.lower() != EXPECTED_CHAIN_ID:
        raise SystemExit(f"STOP: expected chain 1404, got {chain}")

    # SQLite commits each completed block range and each fetched transaction.
    # The JSON checkpoint is a human-readable progress report, not the recovery data.
    db = sqlite3.connect(CHECKPOINT_DB)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
    db.execute("CREATE TABLE IF NOT EXISTS ranges (contract TEXT PRIMARY KEY, next_block INTEGER NOT NULL)")
    db.execute("CREATE TABLE IF NOT EXISTS logs (contract TEXT, tx TEXT, log_index INTEGER, raw TEXT NOT NULL, PRIMARY KEY(contract, tx, log_index))")
    db.execute("CREATE TABLE IF NOT EXISTS tx_inputs (tx TEXT PRIMARY KEY, input TEXT NOT NULL)")
    db.commit()
    meta = dict(db.execute("SELECT key,value FROM meta"))
    if meta:
        if meta.get("rpc") != RPC or meta.get("chain") != chain.lower():
            raise SystemExit("STOP: checkpoint belongs to a different RPC/chain. Use a separate directory or archive the checkpoint database.")
        head = int(meta["snapshot_block"])
        snapshot_hash = meta["snapshot_hash"]
        actual = rpc("eth_getBlockByNumber", [hex(head), False])
        if not actual or actual.get("hash", "").lower() != snapshot_hash.lower():
            raise SystemExit("STOP: saved snapshot block hash differs from RPC. Refusing unsafe resume.")
        print(f"RESUMING snapshot {head:,} ({snapshot_hash})", flush=True)
    else:
        head = int(rpc("eth_blockNumber", []), 16)
        block = rpc("eth_getBlockByNumber", [hex(head), False])
        if not block or not block.get("hash"):
            raise RuntimeError("Cannot establish snapshot block hash")
        snapshot_hash = block["hash"]
        db.executemany("INSERT INTO meta(key,value) VALUES (?,?)", [
            ("rpc", RPC), ("chain", chain.lower()),
            ("snapshot_block", str(head)), ("snapshot_hash", snapshot_hash)])
        db.commit()
        print(f"NEW snapshot {head:,} ({snapshot_hash})", flush=True)

    def progress(stage, **extra):
        state = {"stage": stage, "rpc_url": RPC, "chain_id": chain,
                 "snapshot_block": head, "snapshot_hash": snapshot_hash,
                 "contract_next_blocks": dict(db.execute("SELECT contract,next_block FROM ranges")),
                 "saved_claim_logs": db.execute("SELECT COUNT(*) FROM logs").fetchone()[0],
                 "saved_transactions": db.execute("SELECT COUNT(*) FROM tx_inputs").fetchone()[0]}
        state.update(extra)
        tmp = CHECKPOINT.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(state, indent=2), encoding="utf-8")
        tmp.replace(CHECKPOINT)

    for name, addr in VESTING:
        code = rpc("eth_getCode", [addr, hex(head)])
        if not code or code == "0x":
            raise SystemExit(f"STOP: no bytecode at {name} {addr}")
        print(f"{name}: bytecode confirmed", flush=True)

    for name, addr in VESTING:
        contract = addr.lower()
        record = db.execute("SELECT next_block FROM ranges WHERE contract=?", (contract,)).fetchone()
        cur = record[0] if record else 0
        chunk = 10000  # Conservative initial window; shrink on RPC rejection.
        print(f"\n{name}: starting/resuming at block {cur:,} of {head:,}", flush=True)
        while cur <= head:
            hi = min(head, cur + chunk - 1)
            try:
                result = rpc("eth_getLogs", [{"address": addr, "fromBlock": hex(cur),
                                               "toBlock": hex(hi), "topics": [CLAIM_TOPIC]}]) or []
            except Exception as exc:
                if chunk <= 100:
                    progress("log_scan_error", error=str(exc))
                    raise
                chunk = max(100, chunk // 2)
                print(f"  RPC rejected range; reducing to {chunk:,} blocks", flush=True)
                continue
            with db:
                for raw in result:
                    db.execute("INSERT OR IGNORE INTO logs(contract,tx,log_index,raw) VALUES (?,?,?,?)",
                               (contract, raw["transactionHash"].lower(), int(raw["logIndex"], 16), json.dumps(raw)))
                db.execute("INSERT OR REPLACE INTO ranges(contract,next_block) VALUES (?,?)", (contract, hi + 1))
            cur = hi + 1
            progress("scanning_logs", current_contract=name)
            print(f"  blocks through {hi:,}: {len(result):,} events; checkpoint saved", flush=True)
            if chunk < 10000:
                chunk = min(10000, chunk * 2)

    all_logs = []
    for contract, raw_json in db.execute("SELECT contract,raw FROM logs ORDER BY contract,tx,log_index"):
        dec = decode_claim_log(json.loads(raw_json))
        if dec and dec["amount"] > 0:
            dec["vesting_contract"] = contract
            dec["vesting_name"] = next(name for name, addr in VESTING if addr.lower() == contract)
            all_logs.append(dec)
    print(f"\nClaim events: {len(all_logs):,}; unique wallets: {len(set(x['wallet'].lower() for x in all_logs)):,}", flush=True)
    progress("decoding_transactions")

    # Combine multiple matching Claim events from same wallet/contract/transaction.
    txclaims = {}
    for x in all_logs:
        k = (x["vesting_contract"], x["wallet"].lower(), x["tx"])
        if k not in txclaims:
            txclaims[k] = dict(x)
        else:
            txclaims[k]["amount"] += x["amount"]
            txclaims[k]["log_index"] = min(txclaims[k]["log_index"], x["log_index"])

    # Fetch each unique transaction once and decode the allocation package.
    package_rows = {}
    undecoded = []
    items = list(txclaims.values())
    # A null RPC result is not an exception: retry it explicitly, then defer.
    # Never count unavailable transaction inputs as undecoded packages.
    def fetch_input(h):
        cached = db.execute("SELECT input FROM tx_inputs WHERE tx=?", (h,)).fetchone()
        if cached:
            return cached[0]
        for attempt, delay in enumerate((2, 4, 8, 16, 32), 1):
            try:
                tx = rpc("eth_getTransactionByHash", [h])
                if tx and isinstance(tx.get("input"), str) and tx["input"] != "0x":
                    with db:
                        db.execute("INSERT OR IGNORE INTO tx_inputs(tx,input) VALUES (?,?)", (h, tx["input"]))
                    return tx["input"]
                reason = "null transaction or missing input"
            except Exception as exc:
                reason = str(exc)
            print(f"  Missing input {h}: attempt {attempt}/5 ({reason}); waiting {delay}s", flush=True)
            time.sleep(delay)
        return None

    pending = []
    for i, c in enumerate(items, 1):
        h = c["tx"]
        tx_input = fetch_input(h)
        if tx_input is None:
            pending.append((i, c))
            progress("decoding_transactions", decoded_through=i,
                     total_transactions=len(items), pending_transactions=len(pending))
            print(f"  Deferred {h}; continuing scan ({len(pending)} pending)", flush=True)
            continue
        pkg = decode_package(tx_input, c["vesting_contract"])
        if not pkg:
            undecoded.append(c)
            c["package_key"] = ""
            c["batch"] = ""
            continue
        c["package_key"] = pkg["key"]
        c["batch"] = "" if pkg["batch"] is None else pkg["batch"]
        a0, a1, a2 = pkg["alloc"]
        pk = (c["wallet"].lower(), pkg["key"])
        if pk not in package_rows:
            package_rows[pk] = {
                "wallet": c["wallet"].lower(), "vesting_name": c["vesting_name"],
                "vesting_contract": c["vesting_contract"], "package_key": pkg["key"],
                "batch": c["batch"], "allocation_0": a0, "allocation_1": a1,
                "bonus": a2, "allocated": a0 + a1, "original_total": a0 + a1 + a2,
                "claimed": 0, "claim_count": 0, "first_block": c["block"]}
        p = package_rows[pk]
        p["claimed"] += c["amount"]
        p["claim_count"] += 1
        p["first_block"] = min(p["first_block"], c["block"])
        if i % 250 == 0 or i == len(items):
            progress("decoding_transactions", decoded_through=i, total_transactions=len(items), undecoded=len(undecoded), pending_transactions=len(pending))
            print(f"Decoded {i:,}/{len(items):,} transactions; {len(package_rows):,} packages; {len(undecoded):,} undecoded", flush=True)

    # Retry deferred inputs after the rest of the RPC workload is complete.
    if pending:
        print(f"\nRetrying {len(pending):,} deferred transactions...", flush=True)
    unresolved = []
    for i, c in pending:
        h = c["tx"]
        tx_input = fetch_input(h)
        if tx_input is None:
            unresolved.append(h)
            continue
        pkg = decode_package(tx_input, c["vesting_contract"])
        if not pkg:
            undecoded.append(c)
            c["package_key"] = ""
            c["batch"] = ""
            continue
        c["package_key"] = pkg["key"]
        c["batch"] = "" if pkg["batch"] is None else pkg["batch"]
        a0, a1, a2 = pkg["alloc"]
        pk = (c["wallet"].lower(), pkg["key"])
        if pk not in package_rows:
            package_rows[pk] = {
                "wallet": c["wallet"].lower(), "vesting_name": c["vesting_name"],
                "vesting_contract": c["vesting_contract"], "package_key": pkg["key"],
                "batch": c["batch"], "allocation_0": a0, "allocation_1": a1,
                "bonus": a2, "allocated": a0 + a1, "original_total": a0 + a1 + a2,
                "claimed": 0, "claim_count": 0, "first_block": c["block"]}
        p = package_rows[pk]
        p["claimed"] += c["amount"]
        p["claim_count"] += 1
        p["first_block"] = min(p["first_block"], c["block"])

    if unresolved:
        missing_path = Path("bdag_missing_transactions.txt")
        missing_path.write_text("\n".join(unresolved) + "\n", encoding="utf-8")
        progress("transaction_error", missing_transactions=len(unresolved),
                 missing_list=str(missing_path))
        raise RuntimeError(f"{len(unresolved)} transaction inputs remain unavailable; "
                           f"hashes saved to {missing_path}. Run again to resume; "
                           "CSV totals were NOT generated from incomplete data.")

    # Package detail CSV
    packages = sorted(package_rows.values(), key=lambda r:(r["wallet"],r["vesting_contract"],str(r["batch"])))
    with PACKAGES_CSV.open("w", newline="", encoding="utf-8") as f:
        fields = ["rpc_url","snapshot_block","snapshot_hash","wallet","vesting_name","vesting_contract","batch","allocation_0_bdag",
                  "allocation_1_bdag","allocated_bdag","bonus_bdag","original_total_bdag",
                  "claimed_bdag","unclaimed_bdag","claim_count","first_block","package_key"]
        w = csv.DictWriter(f, fieldnames=fields); w.writeheader()
        for p in packages:
            w.writerow({"rpc_url":RPC,"snapshot_block":head,"snapshot_hash":snapshot_hash,
                "wallet":p["wallet"],"vesting_name":p["vesting_name"],
                "vesting_contract":p["vesting_contract"],"batch":p["batch"],
                "allocation_0_bdag":bdag_str(p["allocation_0"]),
                "allocation_1_bdag":bdag_str(p["allocation_1"]),
                "allocated_bdag":bdag_str(p["allocated"]),
                "bonus_bdag":bdag_str(p["bonus"]),
                "original_total_bdag":bdag_str(p["original_total"]),
                "claimed_bdag":bdag_str(p["claimed"]),
                "unclaimed_bdag":bdag_str(p["original_total"]-p["claimed"]),
                "claim_count":p["claim_count"],"first_block":p["first_block"],
                "package_key":p["package_key"],
            })

    # Claim tx CSV
    with CLAIMS_CSV.open("w", newline="", encoding="utf-8") as f:
        fields=["rpc_url","snapshot_block","snapshot_hash","wallet","vesting_name","vesting_contract","block","transaction_hash",
                "claim_index","claimed_bdag","batch","package_key"]
        w=csv.DictWriter(f,fieldnames=fields); w.writeheader()
        for c in sorted(items,key=lambda r:(r["block"],r["log_index"])):
            w.writerow({"rpc_url":RPC,"snapshot_block":head,"snapshot_hash":snapshot_hash,
                "wallet":c["wallet"].lower(),"vesting_name":c["vesting_name"],
                "vesting_contract":c["vesting_contract"],"block":c["block"],
                "transaction_hash":c["tx"],"claim_index":c["claim_index"],
                "claimed_bdag":bdag_str(c["amount"]),"batch":c.get("batch",""),
                "package_key":c.get("package_key",""),
            })

    # Wallet rollup. Allocation totals only include decoded unique packages.
    wallets = defaultdict(lambda: {"allocated":0,"bonus":0,"original":0,"claimed":0,
                                   "packages":0,"claims":0,"contracts":set()})
    for p in packages:
        r=wallets[p["wallet"]]
        r["allocated"] += p["allocated"]; r["bonus"] += p["bonus"]
        r["original"] += p["original_total"]; r["claimed"] += p["claimed"]
        r["packages"] += 1; r["claims"] += p["claim_count"]; r["contracts"].add(p["vesting_name"])

    with SUMMARY_CSV.open("w", newline="", encoding="utf-8") as f:
        fields=["rpc_url","snapshot_block","snapshot_hash","wallet","vesting_contracts","allocation_packages","claim_transactions",
                "allocated_bdag","bonus_bdag","original_total_bdag","claimed_bdag","unclaimed_bdag"]
        w=csv.DictWriter(f,fieldnames=fields); w.writeheader()
        for wallet,r in sorted(wallets.items()):
            w.writerow({"rpc_url":RPC,"snapshot_block":head,"snapshot_hash":snapshot_hash,
                "wallet":wallet,"vesting_contracts":"; ".join(sorted(r["contracts"])),
                "allocation_packages":r["packages"],"claim_transactions":r["claims"],
                "allocated_bdag":bdag_str(r["allocated"]),"bonus_bdag":bdag_str(r["bonus"]),
                "original_total_bdag":bdag_str(r["original"]),"claimed_bdag":bdag_str(r["claimed"]),
                "unclaimed_bdag":bdag_str(r["original"]-r["claimed"]),
            })

    total_alloc=sum(p["allocated"] for p in packages)
    total_bonus=sum(p["bonus"] for p in packages)
    total_orig=sum(p["original_total"] for p in packages)
    total_claimed=sum(c["amount"] for c in items)
    totals = f"""BlockDAG vesting scan
RPC: {RPC}
Chain ID: {chain} ({int(chain,16)})
Snapshot block: {head}
Snapshot hash: {snapshot_hash}

Claim event rows: {len(all_logs)}
Claim transactions (wallet+contract+tx): {len(items)}
Unique claimant wallets discovered: {len(set(c["wallet"].lower() for c in items))}
Decoded unique allocation packages: {len(packages)}
Wallets with decoded allocations: {len(wallets)}
Undecoded claim transactions: {len(undecoded)}

TOTAL ALLOCATED (non-bonus): {bdag_str(total_alloc)} BDAG
TOTAL BONUS:                 {bdag_str(total_bonus)} BDAG
TOTAL ORIGINAL + BONUS:      {bdag_str(total_orig)} BDAG
TOTAL CLAIMED (events):      {bdag_str(total_claimed)} BDAG
"""
    TOTALS_TXT.write_text(totals, encoding="utf-8")
    print("\n" + totals)
    progress("complete", decoded_packages=len(packages), undecoded=len(undecoded))
    db.close()
    print("Wrote:", SUMMARY_CSV, PACKAGES_CSV, CLAIMS_CSV, TOTALS_TXT)

if __name__ == "__main__":
    main()
