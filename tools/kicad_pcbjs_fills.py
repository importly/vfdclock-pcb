"""Put pcbjs's own pour fills into the exported KiCad board, so KiCad shows the copper that is ordered.

Runs under KiCad's Python (it needs pcbnew):
  "C:/Program Files/KiCad/10.0/bin/python.exe" tools/kicad_pcbjs_fills.py kicad/vfdclock-carrier.kicad_pcb

Reads each pour's fill from the built site (.pcbjs/dist/boards/<name>.json), outer rings and holes,
fractures it as KiCad stores fills, and saves the board in KiCad's own format. Refilling in KiCad
(B) replaces these with KiCad's own fill.
"""
import json
import math
import os
import sys

import pcbnew

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
path = os.path.abspath(sys.argv[1])
board = pcbnew.LoadBoard(path)
name = os.path.splitext(os.path.basename(path))[0]
site = json.load(open(os.path.join(ROOT, '.pcbjs', 'dist', 'boards', name + '.json'), encoding='utf-8'))

# item id -> its rings
rings, r = {}, site['shapes']['rings']
k = p = 0
for item_id, n in zip(r['ids'], r['n']):
    out = []
    for _ in range(n):
        m = r['len'][k]
        out.append([(r['xy'][2 * (p + j)], r['xy'][2 * (p + j) + 1]) for j in range(m)])
        p += m
        k += 1
    rings[item_id] = out


def area(ring):
    return sum(ring[i][0] * ring[i - 1][1] - ring[i - 1][0] * ring[i][1] for i in range(len(ring))) / 2


def inside(pt, ring):
    x, y = pt
    c = False
    for i in range(len(ring)):
        (x1, y1), (x2, y2) = ring[i - 1], ring[i]
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
            c = not c
    return c


fills = {}
for it in site['items']:
    if it['kind'] == 'zone':
        fills[(it['net'], it['layers'][0])] = rings[it['id']]

done = 0
for zone in board.Zones():
    if zone.GetIsRuleArea():
        continue
    key = (zone.GetNetname(), board.GetLayerName(zone.GetLayer()))
    rs = fills.get(key)
    if rs is None:
        sys.exit(f'no pcbjs fill for {key}')
    # outer rings wind one way, holes the other; each hole goes in the outer ring that holds it
    sign = 1 if area(max(rs, key=lambda x: abs(area(x)))) > 0 else -1
    outers = [x for x in rs if area(x) * sign > 0]
    holes = [x for x in rs if area(x) * sign < 0]

    def polyset(rings_):
        ps = pcbnew.SHAPE_POLY_SET()
        for ring in rings_:
            i = ps.NewOutline()
            for x, y in ring:
                ps.Append(pcbnew.FromMM(x), pcbnew.FromMM(y), i)
        return ps

    # outer rings less the holes, by KiCad's own polygon booleans, then fractured as KiCad stores fills
    poly = polyset(outers)
    poly.Simplify()
    cut = polyset(holes)
    cut.Simplify()
    poly.BooleanSubtract(cut)
    poly.Fracture()
    zone.SetFilledPolysList(zone.GetLayer(), poly)
    zone.SetIsFilled(True)
    zone.SetNeedRefill(False)
    done += 1
    print(f'{key}: {len(outers)} piece(s), {len(holes)} holes')

# Where pcbjs joined a pad with spokes turned 45 deg (it tries them when the straight set is blocked),
# give the pad that angle too, so a refill in KiCad (B) joins it the same way. Found by probing
# pcbjs's fill in each pad's thermal gap along both spoke sets.
GAP = 0.5


def spoke_hits(pad, poly, degs):
    c = pad.GetPosition()
    w, h = pcbnew.ToMM(pad.GetSize().x) / 2, pcbnew.ToMM(pad.GetSize().y) / 2
    r = math.radians(-pad.GetOrientation().AsDegrees())
    n = 0
    for d in degs:
        ux, uy = math.cos(math.radians(d)), math.sin(math.radians(d))
        t = min(w / abs(ux) if abs(ux) > 1e-9 else 1e9, h / abs(uy) if abs(uy) > 1e-9 else 1e9) + GAP / 2
        px, py = ux * t, uy * t
        bx, by = px * math.cos(r) - py * math.sin(r), px * math.sin(r) + py * math.cos(r)
        n += poly.Contains(pcbnew.VECTOR2I(c.x + pcbnew.FromMM(bx), c.y + pcbnew.FromMM(by)))
    return n


pours = {(z.GetNetname(), z.GetLayer()): z for z in board.Zones() if not z.GetIsRuleArea()}
turned = []
for fp in board.Footprints():
    for pad in fp.Pads():
        if pad.GetLocalZoneConnection() == pcbnew.ZONE_CONNECTION_FULL:
            continue
        for layer in (pcbnew.F_Cu, pcbnew.B_Cu):
            z = pours.get((pad.GetNetname(), layer))
            if not z or not pad.IsOnLayer(layer) or z.GetPadConnection() == pcbnew.ZONE_CONNECTION_FULL:
                continue
            poly = z.GetFilledPolysList(layer)
            if spoke_hits(pad, poly, (45, 135, 225, 315)) > spoke_hits(pad, poly, (0, 90, 180, 270)):
                pad.SetThermalSpokeAngleDegrees(45)
                turned.append(f'{fp.GetReference()}/{pad.GetNumber()}')
                break
print(f'45 deg spokes, as pcbjs joins them: {", ".join(sorted(set(turned)))}')

# carry the silk's outline font (fonts/) in the board file, so it shows on any machine
try:
    board.EmbedFonts()
    print('fonts embedded')
except Exception as e:
    print(f'fonts not embedded ({e}); install them to see the silk text in its face')

board.Save(path)
print(f'{path}: {done} pours filled as pcbjs fills them')
