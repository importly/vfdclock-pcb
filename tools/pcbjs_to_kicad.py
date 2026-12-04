"""Export the pcbjs board to a KiCad project, for inspecting and editing it in KiCad.

pcbjs 0.1.2 has no KiCad export, so this reads the compiled board through `pcbjs script` (parts, pads,
tracks with their arcs, vias, silk, fab, courtyard, outline) and the built site's board JSON (3D models,
keepouts, BOM fields), and writes a .kicad_pcb (KiCad 8 format, which KiCad 10 opens and upgrades)
with a .kicad_pro holding pcbjs's rules and net classes.

Zones are written unfilled; tools/kicad_pcbjs_fills.py then puts pcbjs's own fills in (the copper that
is ordered) and saves in KiCad's format. The KiCad files are a copy: edits there do not flow back
into pcb.tsx.

usage, in pcb/:   npx pcbjs build -q
                  python tools/pcbjs_to_kicad.py [out dir, default kicad/]
                  "C:/Program Files/KiCad/10.0/bin/python.exe" tools/kicad_pcbjs_fills.py kicad/vfdclock-carrier.kicad_pcb
check:            kicad-cli pcb drc --severity-all kicad/vfdclock-carrier.kicad_pcb
"""
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import uuid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(ROOT, 'kicad')

# ---------------------------------------------------------------- board settings pcbjs keeps in source, not in its records
# pcb.tsx: J2 and J1 thermal maps; lib/esp32s3Wroom1.tsx and lib/jlcParts.tsx (MAX98357A): the ground pads; pour(V5, ..., { connect: 'solid' })
SOLID_PADS = {('J2', '9'), ('J2', '11'), ('J2', '13'), ('J2', '14'), ('J1', '2'), ('J1', '3'), ('U5', '41'), ('U9', '17')}
SOLID_POURS = {'V5'}
# pcb.tsx classes; clearance is the board's 0.127 (pcbjs classes set none)
CLASSES = {'sig': 0.25, 'v33': 0.5, 'power': 0.8, 'gnd': 0.6}
# Parts with no paste on any pad: lib/esp32s3Wroom1.tsx PASTE false, U5 is hand-soldered
NO_PASTE = {'U5'}
# U5's ground pad, when it has paste: eight 0.9 mm squares round its centre hole (lib/esp32s3Wroom1.tsx)
EP_PASTE = [(dx, dy) for dx in (-1.4, 0, 1.4) for dy in (-1.4, 0, 1.4) if (dx, dy) != (0, 0)]
EP_PASTE_SIZE = 0.9
KICAD_MODELS = 'C:/Program Files/KiCad/10.0/share/kicad/3dmodels/'
# pcbjs draws these bodies itself; KiCad's library has the same packages
GENERATED_MODELS = {
    'pcbjs:R_0805_2012Metric': 'Resistor_SMD.3dshapes/R_0805_2012Metric.step',
    'pcbjs:C_0805_2012Metric': 'Capacitor_SMD.3dshapes/C_0805_2012Metric.step',
    'pcbjs:LED_0805_2012Metric': 'LED_SMD.3dshapes/LED_0805_2012Metric.step',
}

DUMP = r"""
const J = (x: any) => (x && typeof x.toJSON === 'function' ? x.toJSON() : x)
const layers = ['F.Cu', 'B.Cu', 'F.SilkS', 'B.SilkS', 'F.Fab', 'B.Fab', 'F.CrtYd', 'B.CrtYd', 'Edge.Cuts', 'F.Mask', 'B.Mask', 'F.Paste', 'B.Paste', 'Dwgs.User', 'Cmts.User']
const items: Record<string, any> = {}
for (const l of layers) {
  let got: any[] = []
  try { got = board.items.on(l) } catch (e) { got = [] }
  for (const i of got) { const r = J(i); items[r.ref ?? r.id] = r }
}
JSON.stringify({ name: board.name, rev: board.rev, parts: board.parts().map(J), nets: board.nets().map(J), items: Object.values(items) })
"""

NS = uuid.UUID('6f1c7a52-8f3e-4c55-9d1e-6b0c6a3d2f10')


def uid(*key):
    return str(uuid.uuid5(NS, '/'.join(map(str, key))))


def f(x):
    s = f'{x:.6f}'.rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else s


def q(s):
    return '"' + str(s).replace('\\', '\\\\').replace('"', '\\"') + '"'


def xy(p):
    return f'{f(p[0])} {f(p[1])}'


# ---------------------------------------------------------------- inputs
def load():
    pcbjs = os.path.join(ROOT, 'node_modules', '@pcbjs', 'pcbjs', 'bin', 'pcbjs.js')
    r = subprocess.run(['node', pcbjs, 'script', '--timeout', '30000', DUMP], cwd=ROOT,
                       capture_output=True, text=True, encoding='utf-8')
    if r.returncode:
        sys.exit('pcbjs script failed:\n' + r.stderr)
    board = json.loads(r.stdout)
    site_path = os.path.join(ROOT, '.pcbjs', 'dist', 'boards', board['name'] + '.json')
    if not os.path.exists(site_path):
        sys.exit(f'{site_path} is missing: run `npx pcbjs build -q` first')
    site = json.load(open(site_path, encoding='utf-8'))
    return board, site


# ---------------------------------------------------------------- geometry
def local(p, at, rot):
    """A board point in a footprint's frame. KiCad and pcbjs both turn counter-clockwise on screen, y down."""
    t = math.radians(rot)
    dx, dy = p[0] - at[0], p[1] - at[1]
    return (dx * math.cos(t) - dy * math.sin(t), dx * math.sin(t) + dy * math.cos(t))


def arc_mid(prim):
    """KiCad wants start, mid, end; pcbjs gives the centre and cw, clockwise on screen (angles grow, y down)."""
    (fx, fy), (tx, ty), (cx, cy) = prim['from'], prim['to'], prim['center']
    a0, a1 = math.atan2(fy - cy, fx - cx), math.atan2(ty - cy, tx - cx)
    r = math.hypot(fx - cx, fy - cy)
    if prim.get('cw'):
        sweep = (a1 - a0) % (2 * math.pi) or 2 * math.pi
    else:
        sweep = -((a0 - a1) % (2 * math.pi) or 2 * math.pi)
    am = a0 + sweep / 2
    return (cx + r * math.cos(am), cy + r * math.sin(am))


def shapes(item, tf, prefix, layer, key):
    """An item's paths as KiCad graphics: lines and arcs from its primitives, else polygons and polylines."""
    out = []
    width = item.get('width', 0.1)
    stroke = f'(stroke (width {f(width)}) (type solid))'
    prims = item.get('prims') or []
    if prims and isinstance(prims[0], dict):
        prims = [prims]
    for k, path in enumerate(item.get('paths') or []):
        closed = (item.get('closed') or [False] * (k + 1))[k]
        pp = prims[k] if k < len(prims) else None
        n = f'{key}/{k}'
        if item.get('fill') and closed:
            pts = ' '.join(f'(xy {xy(tf(p))})' for p in path)
            out.append(f'({prefix}_poly (pts {pts}) {stroke} (fill solid) (layer {q(layer)}) (uuid {q(uid(n))}))')
            continue
        if pp:
            arcs = [p for p in pp if p['kind'] == 'arc']
            if closed and len(arcs) == len(pp) and len({tuple(a['center']) for a in arcs}) == 1:
                c = arcs[0]['center']
                out.append(f'({prefix}_circle (center {xy(tf(c))}) (end {xy(tf(arcs[0]["from"]))}) {stroke} (fill none) '
                           f'(layer {q(layer)}) (uuid {q(uid(n))}))')
                continue
            for j, p in enumerate(pp):
                if p['kind'] == 'arc':
                    out.append(f'({prefix}_arc (start {xy(tf(p["from"]))}) (mid {xy(tf(arc_mid(p)))}) (end {xy(tf(p["to"]))}) '
                               f'{stroke} (layer {q(layer)}) (uuid {q(uid(n, j))}))')
                else:
                    out.append(f'({prefix}_line (start {xy(tf(p["from"]))}) (end {xy(tf(p["to"]))}) {stroke} '
                               f'(layer {q(layer)}) (uuid {q(uid(n, j))}))')
            continue
        if closed and len(path) > 2:
            pts = ' '.join(f'(xy {xy(tf(p))})' for p in path)
            out.append(f'({prefix}_poly (pts {pts}) {stroke} (fill none) (layer {q(layer)}) (uuid {q(uid(n))}))')
        else:
            for j in range(len(path) - 1):
                out.append(f'({prefix}_line (start {xy(tf(path[j]))}) (end {xy(tf(path[j + 1]))}) {stroke} '
                           f'(layer {q(layer)}) (uuid {q(uid(n, j))}))')
    return out


def ttf_info(path):
    """family, style, unitsPerEm and cap height of a TrueType font, from its name, head and OS/2 tables."""
    d = open(path, 'rb').read()
    tables = {}
    for i in range(struct.unpack('>H', d[4:6])[0]):
        tag, _, off, ln = struct.unpack('>4sIII', d[12 + 16 * i:28 + 16 * i])
        tables[tag.decode('latin-1')] = off
    def name(nid):
        off = tables['name']
        count, strings = struct.unpack('>HH', d[off + 2:off + 6])
        for i in range(count):
            pid, _, _, n, ln, o = struct.unpack('>6H', d[off + 6 + 12 * i:off + 18 + 12 * i])
            if n == nid and pid == 3:
                return d[off + strings + o:off + strings + o + ln].decode('utf-16-be')
        return ''
    upm = struct.unpack('>H', d[tables['head'] + 18:tables['head'] + 20])[0]
    cap = struct.unpack('>h', d[tables['OS/2'] + 88:tables['OS/2'] + 90])[0]
    return name(16) or name(1), name(17) or name(2), upm, cap


# outline fonts of the project, keyed as pcbjs names them in a text item: "<family> <style>"
FONTS = {}
for fn in sorted(os.listdir(os.path.join(ROOT, 'fonts'))) if os.path.isdir(os.path.join(ROOT, 'fonts')) else []:
    if fn.lower().endswith(('.ttf', '.otf')):
        fam, style, upm, cap = ttf_info(os.path.join(ROOT, 'fonts', fn))
        FONTS[f'{fam} {style}'] = {'family': fam, 'bold': 'bold' in style.lower(), 'italic': 'italic' in style.lower(),
                                   'em': upm / cap}


def text_place(t):
    """KiCad's (at x y rot), font and justify for a pcbjs text item, centred on its ink along the line.
    pcbjs's at is the cap block's centre; KiCad's centred TrueType text has its baseline 0.415 x height
    below at, and draws an em of 1.4 x height (fonts.md, KiCad's text sizes)."""
    rot = t.get('rot', 0) or 0
    a = math.radians(rot)
    u = (math.cos(a), -math.sin(a))          # along the line, screen y down, turning counter-clockwise
    v = (math.sin(a), math.cos(a))           # down the line
    b = t['bbox']
    cx, cy = b['x'] + b['w'] / 2, b['y'] + b['h'] / 2
    ax, ay = t['at']
    along = (cx - ax) * u[0] + (cy - ay) * u[1]
    size = t['size']
    ff = FONTS.get(t.get('font') or '')
    if ff:
        h = size * ff['em'] / 1.4
        down = size / 2 - 0.415 * h          # pcbjs baseline is size/2 below its at
        style = f'(face {q(ff["family"])}) (size {f(h)} {f(h)}) (thickness 0.15)' + (' (bold yes)' if ff['bold'] else '') + (' (italic yes)' if ff['italic'] else '')
    else:
        down = 0.0
        style = f'(size {f(size)} {f(size)}) (thickness {f(t.get("thickness") or 0.15)})'
    x = ax + u[0] * along + v[0] * down
    y = ay + u[1] * along + v[1] * down
    eff = f'(effects (font {style}){" (justify mirror)" if t.get("mirrored") else ""})'
    return (x, y), rot, eff


def font(t):
    return text_place(t)[2]


# ---------------------------------------------------------------- 3D models
def model_path(file):
    p = file.replace('\\', '/')
    if p.startswith(KICAD_MODELS):
        return '${KICAD10_3DMODEL_DIR}/' + p[len(KICAD_MODELS):]
    if p.startswith('kicad:'):
        return '${KICAD10_3DMODEL_DIR}/' + p[len('kicad:'):]
    src = os.path.join(ROOT, p)
    if p.startswith('.pcbjs/'):
        # fetched LCSC models live in the git-ignored cache: copy them beside the KiCad project
        os.makedirs(os.path.join(OUT, '3dmodels'), exist_ok=True)
        shutil.copyfile(src, os.path.join(OUT, '3dmodels', os.path.basename(p)))
        return '${KIPRJMOD}/3dmodels/' + os.path.basename(p)
    return '${KIPRJMOD}/' + os.path.relpath(src, OUT).replace('\\', '/')


def model(sfp):
    step = sfp.get('step')
    if step:
        path, t = model_path(step['file']), step['transform']
    elif sfp['id'] in GENERATED_MODELS:
        path, t = '${KICAD10_3DMODEL_DIR}/' + GENERATED_MODELS[sfp['id']], {}
    else:
        return None
    o, s, r = t.get('offset', [0, 0, 0]), t.get('scale', [1, 1, 1]), t.get('rotate', [0, 0, 0])
    return (f'(model {q(path)} (offset (xyz {f(o[0])} {f(o[1])} {f(o[2])})) (scale (xyz {f(s[0])} {f(s[1])} {f(s[2])})) '
            f'(rotate (xyz {f(r[0])} {f(r[1])} {f(r[2])})))')


# ---------------------------------------------------------------- the board
def main():
    board, site = load()
    nets = sorted(n['ref'][len('net:'):] for n in board['nets'])
    net_no = {n: i + 1 for i, n in enumerate(nets)}
    net_class = {n['ref'][len('net:'):]: n.get('class') for n in board['nets']}
    netref = lambda n: f'(net {net_no[n]} {q(n)})' if n else ''
    site_fp = {fp['ref']: fp for fp in site['footprints']}
    by_part = {}
    refs = {p['ref'] for p in board['parts']}
    ref_texts = {}
    for it in board['items']:
        if it.get('part') and it['type'] in ('graphic', 'text'):
            by_part.setdefault(it['part'], []).append(it)
        elif it['type'] == 'text' and it['text'] in refs and it['text'] not in ref_texts:
            ref_texts[it['text']] = it   # a ref label drawn as board text: it moves with its footprint in KiCad

    out = ['(kicad_pcb (version 20240108) (generator "pcbjs_to_kicad") (generator_version "8.0")',
           f'(general (thickness {f(site["stackup"]["thickness"])}) (legacy_teardrops no))',
           '(paper "A4")',
           f'(title_block (title {q(board["name"])}) (rev {q(board.get("rev") or "")}) '
           '(comment 1 "Exported from pcbjs (pcb.tsx) by tools/pcbjs_to_kicad.py; pcb.tsx stays the source"))',
           '''(layers
  (0 "F.Cu" signal) (31 "B.Cu" signal)
  (32 "B.Adhes" user "B.Adhesive") (33 "F.Adhes" user "F.Adhesive")
  (34 "B.Paste" user) (35 "F.Paste" user)
  (36 "B.SilkS" user "B.Silkscreen") (37 "F.SilkS" user "F.Silkscreen")
  (38 "B.Mask" user) (39 "F.Mask" user)
  (40 "Dwgs.User" user "User.Drawings") (41 "Cmts.User" user "User.Comments")
  (42 "Eco1.User" user "User.Eco1") (43 "Eco2.User" user "User.Eco2")
  (44 "Edge.Cuts" user) (45 "Margin" user)
  (46 "B.CrtYd" user "B.Courtyard") (47 "F.CrtYd" user "F.Courtyard")
  (48 "B.Fab" user) (49 "F.Fab" user))''',
           f'(setup (pad_to_mask_clearance {f(site["rules"]["maskExpansion"])}) (allow_soldermask_bridges_in_footprints no))',
           '(net 0 "")']
    out += [f'(net {net_no[n]} {q(n)})' for n in nets]

    # ---- footprints
    for part in board['parts']:
        ref, at, rot = part['ref'], part['at'], part['rot']
        sfp = site_fp.get(ref, {})
        back = part.get('side') == 'B'
        cu = 'B.Cu' if back else 'F.Cu'
        tf = lambda p, at=at, rot=rot: local(p, at, rot)
        lines = [f'(footprint {q(part["footprint"])} (layer {q(cu)}) (uuid {q(uid("fp", ref))}) (at {xy(at)}{" " + f(rot) if rot else ""})']
        texts = [t for t in by_part.get(ref, []) if t['type'] == 'text']
        reft = next((t for t in texts if t['text'] == ref), None) or ref_texts.get(ref)
        silk = 'B.SilkS' if back else 'F.SilkS'
        fab = 'B.Fab' if back else 'F.Fab'
        if reft:
            pos, trot, eff = text_place(reft)
            lines.append(f'(property "Reference" {q(ref)} (at {xy(tf(pos))} {f(trot)}) (layer {q(reft["layer"])}) '
                         f'(uuid {q(uid("ref", ref))}) {eff})')
        else:
            lines.append(f'(property "Reference" {q(ref)} (at 0 0 {f(rot)}) (layer {q(fab)}) (hide yes) (uuid {q(uid("ref", ref))}) '
                         '(effects (font (size 1 1) (thickness 0.15))))')
        props = [('Value', part.get('value') or ''), ('Footprint', part['footprint'])]
        for k, v in (sfp.get('fields') or {}).items():
            props.append(('LCSC' if k == 'MPN:LCSC' else k, v))
        for k, v in props:
            lines.append(f'(property {q(k)} {q(v)} (at 0 0 {f(rot)}) (layer {q(fab)}) (hide yes) (uuid {q(uid("prop", ref, k))}) '
                         '(effects (font (size 1 1) (thickness 0.15))))')
        pads = part['pads']
        tht = any(p.get('footprintDrill') and ('F.Cu' in p['layers'] or 'B.Cu' in p['layers']) for p in pads)
        smd = any(not p.get('footprintDrill') for p in pads)
        attr = ['through_hole'] if tht else ['smd'] if smd else []
        if not pads and sfp.get('bom') is False:
            attr.append('board_only')
        if sfp.get('bom') is False:
            attr += ['exclude_from_pos_files', 'exclude_from_bom']
        if attr:
            lines.append(f'(attr {" ".join(attr)})')
        for t in texts:
            if t is not reft:
                pos, trot, eff = text_place(t)
                lines.append(f'(fp_text user {q(t["text"])} (at {xy(tf(pos))} {f(trot)}) (layer {q(t["layer"])}) '
                             f'(uuid {q(uid("fptext", t["ref"]))}) {eff})')
        for g in by_part.get(ref, []):
            if g['type'] == 'graphic':
                lines += shapes(g, tf, 'fp', g['layer'], g['ref'])
        for k, p in enumerate(pads):
            num = p['num']
            drill = p.get('footprintDrill')
            size = p['footprintSize']
            pos = tf(p['at'])
            rot_s = f' {f(p["rot"])}' if p['rot'] else ''
            if drill and 'F.Cu' not in p['layers'] and 'B.Cu' not in p['layers']:
                kind, layers = 'np_thru_hole', '"*.Cu" "*.Mask"'
            elif drill:
                kind, layers = 'thru_hole', '"*.Cu" "*.Mask"'
            else:
                kind = 'smd'
                side = 'B' if 'B.Cu' in p['layers'] else 'F'
                ep = ref == 'U5' and num == '41' and p['shape'] == 'rect'
                layers = f'"{side}.Cu" "{side}.Mask"' if ep or ref in NO_PASTE or part['footprint'].startswith('pcbjs:TestPoint') \
                    else f'"{side}.Cu" "{side}.Paste" "{side}.Mask"'
            s = f'(pad {q(num)} {kind} {p["shape"]} (at {xy(pos)}{rot_s}) (size {f(size[0])} {f(size[1])})'
            if drill:
                s += f' (drill {f(drill[0])})' if abs(drill[0] - drill[1]) < 1e-9 else f' (drill oval {f(drill[0])} {f(drill[1])})'
            s += f' (layers {layers})'
            if p['shape'] == 'roundrect':
                s += ' (roundrect_rratio 0.25)'
            if p.get('net'):
                s += ' ' + netref(p['net'])
            if p.get('name') and p['name'] != num and kind != 'np_thru_hole':
                s += f' (pinfunction {q(p["name"])})'
            if (ref, num) in SOLID_PADS:
                s += ' (zone_connect 2)'
            lines.append(s + f' (uuid {q(uid("pad", ref, k))}))')
            if ref == 'U5' and num == '41' and p['shape'] == 'rect' and ref not in NO_PASTE:
                for j, (dx, dy) in enumerate(EP_PASTE):
                    lines.append(f'(pad "" smd rect (at {f(pos[0] + dx)} {f(pos[1] + dy)}) (size {f(EP_PASTE_SIZE)} {f(EP_PASTE_SIZE)}) '
                                 f'(layers "F.Paste") (uuid {q(uid("paste", ref, j))}))')
        m = model(sfp) if sfp else None
        if m:
            lines.append(m)
        out.append('\n  '.join(lines) + ')')

    # ---- board graphics and text
    ident = lambda p: p
    for it in board['items']:
        if it.get('part'):
            continue
        if it['type'] == 'graphic':
            out += shapes(it, ident, 'gr', it['layer'], it['ref'])
        elif it['type'] == 'text' and ref_texts.get(it['text']) is not it:
            pos, trot, eff = text_place(it)
            out.append(f'(gr_text {q(it["text"])} (at {xy(pos)} {f(trot)}) (layer {q(it["layer"])}) '
                       f'(uuid {q(uid("text", it["ref"]))}) {eff})')

    # ---- copper
    for it in board['items']:
        if it['type'] == 'track':
            w, l, n = f(it['width']), q(it['layer']), net_no.get(it.get('net'), 0)
            prims = it.get('prims')
            if prims:
                for j, p in enumerate(prims):
                    if p['kind'] == 'arc':
                        out.append(f'(arc (start {xy(p["from"])}) (mid {xy(arc_mid(p))}) (end {xy(p["to"])}) (width {w}) (layer {l}) '
                                   f'(net {n}) (uuid {q(uid(it["ref"], j))}))')
                    else:
                        out.append(f'(segment (start {xy(p["from"])}) (end {xy(p["to"])}) (width {w}) (layer {l}) (net {n}) '
                                   f'(uuid {q(uid(it["ref"], j))}))')
            else:
                pts = it['pts']
                for j in range(len(pts) - 1):
                    out.append(f'(segment (start {xy(pts[j])}) (end {xy(pts[j + 1])}) (width {w}) (layer {l}) (net {n}) '
                               f'(uuid {q(uid(it["ref"], j))}))')
        elif it['type'] == 'via':
            out.append(f'(via (at {xy(it["at"])}) (size {f(it["size"])}) (drill {f(it["drill"])}) (layers "F.Cu" "B.Cu") '
                       f'(net {net_no.get(it.get("net"), 0)}) (uuid {q(uid(it["ref"]))}))')

    # ---- pours: pcbjs gives a pour's fill box; its area is the board, or a rectangle (V5_ZONE in pcb.tsx)
    edge = next(i for i in board['items'] if i['type'] == 'graphic' and i['layer'] == 'Edge.Cuts')['bbox']
    ex0, ey0, ex1, ey1 = edge['x'] + 0.025, edge['y'] + 0.025, edge['x'] + edge['w'] - 0.025, edge['y'] + edge['h'] - 0.025
    rules = site['rules']
    for it in board['items']:
        if it['type'] != 'zone':
            continue
        b = it['bbox']
        x0, y0, x1, y1 = b['x'], b['y'], b['x'] + b['w'], b['y'] + b['h']
        snap = lambda v, e: e if abs(v - e) < 1.0 else v
        x0, y0, x1, y1 = snap(x0, ex0), snap(y0, ey0), snap(x1, ex1), snap(y1, ey1)
        connect = '(connect_pads yes (clearance {c}))' if it['net'] in SOLID_POURS else '(connect_pads (clearance {c}))'
        out.append(f'(zone (net {net_no[it["net"]]}) (net_name {q(it["net"])}) (layer {q(it["layer"])}) (uuid {q(uid(it["ref"]))}) '
                   f'(name {q(it["net"] + " pour " + it["layer"])}) (hatch edge 0.5) (priority {it.get("priority", 0)}) '
                   f'{connect.format(c=f(rules["clearance"]))} (min_thickness {f(rules["zoneMinWidth"])}) (filled_areas_thickness no) '
                   f'(fill (thermal_gap 0.5) (thermal_bridge_width 0.5) (island_removal_mode 0)) '
                   f'(polygon (pts (xy {f(x0)} {f(y0)}) (xy {f(x1)} {f(y0)}) (xy {f(x1)} {f(y1)}) (xy {f(x0)} {f(y1)}))))')

    # ---- keepouts as rule areas
    for k, ko in enumerate(site.get('keepouts') or []):
        allowed = lambda forbid: 'not_allowed' if forbid else 'allowed'
        name = f'{ko["ref"]} keepout' if ko.get('ref') else f'keepout {ko["src"]["file"]}:{ko["src"]["line"]}'
        layers = ' '.join(q(l) for l in ko['layers'])
        for j, ring in enumerate(ko['outline']):
            pts = ' '.join(f'(xy {xy(p)})' for p in ring)
            out.append(f'(zone (net 0) (net_name "") (layers {layers}) (uuid {q(uid("keepout", k, j))}) (name {q(name)}) '
                       f'(hatch edge 0.5) (connect_pads (clearance 0)) (min_thickness 0.25) (filled_areas_thickness no) '
                       f'(keepout (tracks {allowed(ko["tracks"])}) (vias {allowed(ko["vias"])}) (pads allowed) '
                       f'(copperpour {allowed(ko["pours"])}) (footprints allowed)) '
                       f'(fill (thermal_gap 0.5) (thermal_bridge_width 0.5)) (polygon (pts {pts})))')
    out.append(')')

    os.makedirs(OUT, exist_ok=True)
    name = board['name']
    with open(os.path.join(OUT, name + '.kicad_pcb'), 'w', encoding='utf-8', newline='\n') as fh:
        fh.write('\n'.join(out) + '\n')
    write_project(name, rules, net_class)
    print(f'{OUT}: {name}.kicad_pcb, {name}.kicad_pro; {len(board["parts"])} footprints, {len(nets)} nets')


def write_project(name, rules, net_class):
    def cls(cname, width):
        return {'name': cname, 'clearance': rules['clearance'], 'track_width': width, 'via_diameter': 0.6, 'via_drill': 0.3,
                'microvia_diameter': 0.3, 'microvia_drill': 0.1, 'diff_pair_gap': 0.25, 'diff_pair_via_gap': 0.25,
                'diff_pair_width': 0.2, 'bus_width': 12, 'wire_width': 6, 'line_style': 0,
                'pcb_color': 'rgba(0, 0, 0, 0.000)', 'schematic_color': 'rgba(0, 0, 0, 0.000)',
                'priority': 2147483647 if cname == 'Default' else 0}
    pro = {
        'meta': {'filename': name + '.kicad_pro', 'version': 1},
        'board': {'design_settings': {
            'defaults': {'board_outline_line_width': 0.05, 'copper_line_width': 0.2, 'silk_line_width': 0.15},
            'rules': {
                'min_clearance': rules['clearance'],
                'min_track_width': rules['minTrackWidth'],
                'min_connection': 0.0,
                'min_via_diameter': rules['minViaDiameter'],
                'min_via_annular_width': rules['minAnnularRing'],
                'min_through_hole_diameter': rules['minDrill'],
                'min_hole_clearance': rules['holeClearanceBy']['via'],
                'min_hole_to_hole': rules['minHoleToHoleBy']['via'],
                'min_copper_edge_clearance': rules['edgeClearance'],
                'solder_mask_to_copper_clearance': 0.0,
                'min_silk_clearance': 0.0,
                'min_text_height': 0.6,
                'min_text_thickness': 0.08,
            },
            'rule_severities': {'lib_footprint_issues': 'ignore', 'lib_footprint_mismatch': 'ignore'},
            'track_widths': [0.0] + sorted(set(CLASSES.values())),
            'via_dimensions': [{'diameter': 0.0, 'drill': 0.0}, {'diameter': 0.6, 'drill': 0.3}],
        }},
        'net_settings': {
            'classes': [cls('Default', CLASSES['sig'])] + [cls(c, w) for c, w in CLASSES.items()],
            'meta': {'version': 3},
            'netclass_patterns': [{'netclass': c, 'pattern': n} for n, c in sorted(net_class.items()) if c],
        },
    }
    with open(os.path.join(OUT, name + '.kicad_pro'), 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(pro, fh, indent=2)
        fh.write('\n')


if __name__ == '__main__':
    main()
