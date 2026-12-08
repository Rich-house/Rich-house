#!/usr/bin/env python3
"""Build the current (v2) WebP derivatives for every stored catalogue image on the server.

Calls POST /api/admin/images/regenerate-derivatives (SuperAdmin only) in small batches.
The server encodes each derivative from the stored original, writes only missing v2 files,
and never changes originals, legacy derivatives or product records.

Dry run by default; add --apply to write. Safe to stop and re-run at any time.

The admin token is read from the RICH_HOUSE_ADMIN_TOKEN environment variable, or from the
file named by --token-file. It is never printed or logged.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

TOKEN_VARIABLE = "RICH_HOUSE_ADMIN_TOKEN"
DEFAULT_BASE_URL = "https://richhouse-api.runasp.net"


def read_token(token_file: str | None) -> str:
    if token_file:
        token = Path(token_file).expanduser().read_text(encoding="utf-8").strip()
    else:
        token = os.environ.get(TOKEN_VARIABLE, "").strip()
    if not token:
        sys.exit(f"No admin token: set {TOKEN_VARIABLE} or pass --token-file.")
    return token


def call(base_url: str, token: str, dry_run: bool, batch_size: int, timeout: float) -> dict:
    query = f"dryRun={'true' if dry_run else 'false'}&batchSize={batch_size}"
    request = urllib.request.Request(
        f"{base_url.rstrip('/')}/api/admin/images/regenerate-derivatives?{query}",
        method="POST",
        data=b"",
        headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")[:300]
        sys.exit(f"HTTP {error.code} from the server: {detail}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--apply", action="store_true", help="write derivatives (default: dry run)")
    parser.add_argument("--batch-size", type=int, default=5, help="originals per request, 1-25 (default 5)")
    parser.add_argument("--base-url", default=DEFAULT_BASE_URL)
    parser.add_argument("--token-file", help=f"file holding the admin token (default: ${TOKEN_VARIABLE})")
    parser.add_argument("--log", help="append each JSON report to this file")
    parser.add_argument("--pause", type=float, default=1.0, help="seconds between batches (default 1)")
    parser.add_argument("--timeout", type=float, default=180.0, help="seconds per request (default 180)")
    args = parser.parse_args()

    token = read_token(args.token_file)
    log = open(args.log, "a", encoding="utf-8") if args.log else None
    started = time.monotonic()
    written = 0
    regenerated = 0

    while True:
        report = call(args.base_url, token, not args.apply, args.batch_size, args.timeout)
        if log:
            log.write(json.dumps(report) + "\n")
            log.flush()
        regenerated += report["regenerated"]
        written += report["bytesWritten"]
        print(
            f"originals {report['originalsFound']}, complete {report['alreadyComplete'] + report['regenerated']}, "
            f"remaining {report['remaining']}, failed {report['failed']}, "
            f"written {written / 1048576:.1f} MiB, {time.monotonic() - started:.0f}s",
            flush=True,
        )
        for failure in report["failures"]:
            print(f"  failed: {failure['original']}: {failure['error']}", flush=True)

        if not args.apply:
            print(f"Dry run: {report['remaining']} originals need derivatives. Nothing was written.")
            for path in report["pending"][:20]:
                print(f"  pending: {path}")
            break
        if report["remaining"] == 0:
            print(f"Done: {regenerated} originals processed in this run.")
            break
        if report["regenerated"] == 0:
            print("Stopped: the last batch made no progress (only failing originals remain).")
            break
        time.sleep(args.pause)

    if log:
        log.close()


if __name__ == "__main__":
    main()
