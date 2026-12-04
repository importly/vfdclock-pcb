"""Write bom-jlcpcb.csv, the BOM in JLCPCB's upload format, from pcbjs's bom.csv.

pcbjs's bom.csv lists designators space-separated in a `Refs` column; JLCPCB's uploader wants
`Comment, Designator, Footprint, LCSC Part #` with comma-separated designators. Only the rows with an
LCSC number go in: those are the parts JLCPCB places. `pcbjs build` deletes this file, so run it after.

usage, in pcb/:   npx pcbjs build -q
                  python tools/jlc_bom.py [fab dir, default .pcbjs/fab/vfdclock-carrier]
"""
import csv
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAB = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(ROOT, '.pcbjs', 'fab', 'vfdclock-carrier')

rows = [r for r in csv.DictReader(open(os.path.join(FAB, 'bom.csv'), newline='', encoding='utf-8'))
        if (r.get('MPN:LCSC') or '').startswith('C')]
out = os.path.join(FAB, 'bom-jlcpcb.csv')
with open(out, 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f)
    w.writerow(['Comment', 'Designator', 'Footprint', 'LCSC Part #'])
    for r in rows:
        w.writerow([r['Value'], ','.join(r['Refs'].split()), r['Footprint'].split(':', 1)[-1], r['MPN:LCSC']])
print(f'{out}: {len(rows)} lines, {sum(len(r["Refs"].split()) for r in rows)} parts')
