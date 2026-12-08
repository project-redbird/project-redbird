# BlockDAG Community Allocation Scan

Resumable edition.

**Warning: This scan can take 24 hours or longer to complete.**

## Running the scanner

Requires Python 3.9 or later. Only Python standard-library modules are used.

Run from a terminal in the scanner's directory:

```sh
python3 scan_bdag_allocations_retry.py
```

Running the same command again in the same directory resumes the saved snapshot.

- Default RPC: `https://rpc.community.bdag-us.org`
- Expected chain ID: `1404` (`0x57c`)

## Output files

### Primary CSV outputs (as in the October study)

- `bdag_wallet_summary.csv`
- `bdag_allocation_packages.csv`

### Additional audit CSV

- `bdag_claim_transactions.csv`

### Other outputs

- `bdag_scan_totals.txt`
- `bdag_scan_checkpoint.json` — readable progress
- `bdag_scan_checkpoint.sqlite3` — actual resume data
- `bdag_missing_transactions.txt` — generated if transaction inputs remain unavailable

## Checkpoints and resuming

**Important:** Keep the `.sqlite3` file and its possible `-wal` and `-shm` companion files. Do not delete them while scanning.

The checkpoint records completed block ranges and retrieved transaction inputs. Restarting the scanner reuses these records. The saved snapshot block and hash are checked before resuming. A different RPC or different block hash causes a safe stop rather than mixing datasets.

To start an entirely new scan at a newer snapshot, move all checkpoint files into an archive folder after the previous scan is complete, and rerun the scanner. Archive old CSVs first so they are not overwritten.

## Scope and limitations

The scanner finds successful Claim event logs; it does not discover failed transactions or prove all historic allocations are complete. The RPC URL and snapshot hash record provenance, but branch identity still requires independent verification against another known Community node.

A new scan uses the current block height, not a fixed historical fork block. Missing transaction inputs cause the scan to stop before generating new CSV totals. Transactions whose inputs cannot be decoded are reported separately in the totals.

## Publication precautions

Generated CSVs and checkpoint files contain wallet-level blockchain data and transaction records. Keep these files out of the repository unless their publication is intentional. Use a public RPC URL without embedded credentials; the scanner records the RPC URL in its outputs.
