"""Set homepage metadata for the alternate Rightful deployment at build time."""
import argparse
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--domain', required=True, choices=['rightful-us.cc', 'rightful.cc', 'rightful-rtfl.onrender.com', 'rightful-rtfl.cc'])
args = parser.parse_args()
path = Path(__file__).resolve().with_name('index.html')
original = path.read_bytes()
head, separator, rest = original.partition(b'</head>')
if not separator or b'<head>' not in head:
    raise SystemExit('Homepage head not found')
old = b'https://rightful.cc/'
new = f'https://{args.domain}/'.encode('ascii')
for marker in (b'rel="canonical" href="', b'property="og:url" content="'):
    if marker + old not in head and marker + new not in head:
        raise SystemExit(f'Expected homepage metadata missing: {marker!r}')
updated = head.replace(old, new) + separator + rest
if updated != original:
    path.write_bytes(updated)
print(f'Homepage metadata configured for {args.domain}')
