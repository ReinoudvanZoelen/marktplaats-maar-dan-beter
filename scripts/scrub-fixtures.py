"""Replace real seller/bidder names and ids in the Marktplaats fixtures with fake ones.

Usage: python scripts/scrub-fixtures.py test/fixtures
Deterministic, and names and ids that are already fake are left alone.
"""
import re
import sys
from pathlib import Path

NAME_PATTERNS = [
    r'"sellerName":"([^"]*)"',
    r'"SellerName","scopeLevel":3,"value":"([^"]*)"',
    r'"nickname":"([^"]*)"',
    r'"@type":"Person","name":"([^"]*)"',
]
ID_PATTERNS = [
    r'"sellerId":(\d+)',
    r'"SellerID","scopeLevel":3,"value":"(\d+)"',
    r'"user":\{"id":(\d+)',
    r'(?:/|\\u002F)u(?:/|\\u002F)[^/"\\]+(?:\\u002F|/)(\d+)',
]

def slug(name):
    return re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')

def main(folder):
    files = sorted(Path(folder).glob('*.html'))
    texts = {f: f.read_text(encoding='utf-8') for f in files}
    everything = '\n'.join(texts.values())

    # Already scrubbed names and ids stay as they are, so the script can run again on new pages.
    is_fake_name = lambda n: re.fullmatch(r'Verkoper \d+', n)
    # A name like "." identifies nobody, and replacing it would hit unrelated text.
    names = sorted({m for p in NAME_PATTERNS for m in re.findall(p, everything)
                    if re.search(r'\w', m) and not is_fake_name(m)})
    ids = sorted({m for p in ID_PATTERNS for m in re.findall(p, everything) if not m.startswith('9000')})
    last_name = max((int(n) for n in re.findall(r'Verkoper (\d+)', everything)), default=0)
    last_id = max((int(i) - 90000000 for i in re.findall(r'\b9000\d{4}\b', everything)), default=0)
    # Names that differ only in case belong to one seller: keep them one seller.
    fake_by_key, name_map = {}, {}
    for name in names:
        key = name.strip().lower()
        fake_by_key.setdefault(key, f'Verkoper {last_name + len(fake_by_key) + 1}')
        name_map[name] = fake_by_key[key]
    id_map = {real: str(90000000 + last_id + i + 1) for i, real in enumerate(ids)}

    for f, text in texts.items():
        for real, fake in sorted(name_map.items(), key=lambda kv: -len(kv[0])):
            text = text.replace(f'"{real}"', f'"{fake}"')
            text = re.sub(r'>(\s*)' + re.escape(real) + r'(\s*)<', lambda m: f'>{m[1]}{fake}{m[2]}<', text)
            s = slug(real)
            if s:
                text = re.sub(r'(/|\\u002F)u(/|\\u002F)' + re.escape(s) + r'(\\u002F|/)', lambda m: f'{m[1]}u{m[2]}{slug(fake)}{m[3]}', text)
            if len(real) >= 5:
                # Names mentioned in ad texts, logo labels and the like.
                text = re.sub(r'(?<!\w)' + re.escape(real) + r'(?!\w)', fake, text, flags=re.I)
        for real, fake in id_map.items():
            text = text.replace('\\u002F' + real, '\\u002F' + fake)
            text = re.sub(r'(?<![\w.])' + real + r'(?!\d)', fake, text)
        text = text.replace('2223XN', '1234AB')
        # Phone numbers written in ad texts.
        text = re.sub(r'(?<![\w.])(?:06[ -]?\d{8}|0\d{2}[ -]\d{3}[ -]?\d{4}|0\d{2}-\d{7}|\+31[ -]?\d[\d -]{8,11}\d)(?!\d)', '012 345 6789', text)
        if text != texts[f]:
            f.write_bytes(text.encode('utf-8'))

    print(f'{len(name_map)} names, {len(id_map)} ids')
    for real in name_map:
        if len(real) >= 5:
            left = [f.name for f in files if real in f.read_text(encoding='utf-8')]
            if left:
                print('still present:', real, left)

main(sys.argv[1])
