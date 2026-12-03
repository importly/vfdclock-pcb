// vfd: mechanical-only reference of the Noritake GU256X128C-3900 module, for the carrier's
// reference() stack. Never ordered: it is not in pcb.config.ts entries.
// Frame: mm, the VFD seen from its rear (component side), origin top-left, the 14 I/O holes on the
// top edge; this board's top face is the VFD's rear, the glass is on its bottom (front) face.
// Data: DS-1604-0001-02, DS-903-0001-00; rear part positions from the owner's photos (lib/frame.ts).
// The visible parts are KiCad models of the same packages, height 0 so they never enter the
// collision check; the grown boxes below are the check's bodies and draw nothing.
// Every rear body is grown by that tolerance plus 1.5 mm clearance (lib/frame.ts), so a clean
// reference-collision on the carrier means >= 1.5 mm from every carrier underside body.
import PCB, { nets, Place, route, type ModelSpec } from '@pcbjs/core'
import { JST_XH, MountingHole, PinHeader, rect } from '@pcbjs/lib'
import { twoLayer } from '@pcbjs/lib/stackups'
import {
  BOARD_H, BOARD_W, CN1_AT, CN4_PIN1, HOLES, IDC_PITCH, VFD_C36, VFD_CN1, VFD_CN4, VFD_DOTS, VFD_GLASS, VFD_HOLE_D,
  VFD_INDUCTORS, VFD_LOW_CORNER, VFD_PARTS, VFD_REAR_3MM, VFD_SW1, VFD_THICKNESS,
} from '../../lib/frame'
import { centred, modelBody } from '../../lib/modelBody'
import { CN4 } from '../../lib/pinout'

const N = nets()

// CN4: IRISO IMSA-9032B-16P box header, odd pins in the column nearer the board centre (-x),
// pin 1 at the I/O-edge end, key slot facing the board centre. Nets as the carrier's J2.
// Drawn with KiCad's shrouded 2x8 box header, the same shape as the IRISO part.
const J4 = PinHeader(8, { rows: 2, pitch: IDC_PITCH, silk: 'none' })('CN4 IMSA-9032B-16P', {
  ref: 'CN4',
  height: VFD_CN4.height,
  model: { file: 'kicad:Connector_IDC.3dshapes/IDC-Header_2x08_P2.54mm_Vertical.step' },
})
  .connect(Object.fromEntries(CN4.map((n, i) => [i + 1, N[n]])))
// CN1: JST B7B-XH-A, serial + 5 V, unused by the carrier.
const J1 = JST_XH(7, { silk: 'none' })('CN1 B7B-XH-A', { ref: 'CN1', height: VFD_CN1.height })
  .connect(Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(p => [p, N[`CN1_${p}`]])))
const MOUNT_HOLES = HOLES.map((_, i) => MountingHole(VFD_HOLE_D)({ ref: `H${i + 1}` }))

/** A body with no pads, centred on its place: a Fab box at a height, for the reference collision check and the 3D view. */
type Box = { x: number; y: number; w: number; h: number; height: number }
const body = (ref: string, value: string, b: Box) => ({
  part: modelBody('ref:Body', centred(b.w, b.h))(value, { ref, height: b.height }),
  at: `${b.x} ${b.y}`,
})
type Rect = { x0: number; y0: number; x1: number; y1: number; height: number }
const block = (ref: string, value: string, r: Rect) =>
  body(ref, value, { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2, w: r.x1 - r.x0, h: r.y1 - r.y0, height: r.height })

const BODIES = [
  // rear parts, each grown by the photo tolerance and the clearance
  body('X7', 'C36 electrolytic', VFD_C36),
  ...VFD_INDUCTORS.map((b, i) => body(`X${8 + i}`, 'power inductor', b)),
  body('X20', 'SW1 DIP switch', VFD_SW1),
  body('X4', 'CN1 housing', VFD_CN1),
  body('X5', 'CN4 shroud', VFD_CN4),
  // everything else: <= 3 mm, except the bottom-right corner, which holds only <= 1.5 mm parts
  ...VFD_REAR_3MM.map((r, i) => block(`X${10 + i}`, 'VFD rear parts <= 3 mm', r)),
  block('X6', 'VFD low corner <= 1.5 mm', VFD_LOW_CORNER),
]

/** A visible part: a model at a part centre from lib/frame.ts, out of the collision check (height 0). */
const kicad = (path: string): ModelSpec => ({ file: `kicad:${path}` })
const box = (w: number, h: number, height: number, color: string): ModelSpec => ({ kind: 'ic', w, h, height, color })
const vis = (ref: string, at: readonly number[], model: ModelSpec, rot = 0, side?: 'B') => ({
  part: modelBody('ref:Visual')(ref, { ref, height: 0, model }),
  at: `${at[0]} ${at[1]} ${rot}deg`,
  side,
})
const P = VFD_PARTS
const VISUALS = [
  // the display glass on the front face, the side away from the carrier, and its dot area
  vis('X3', [VFD_GLASS.x, VFD_GLASS.y], box(VFD_GLASS.w, VFD_GLASS.h, VFD_GLASS.height, '#3c4246'), 0, 'B'),
  vis('X2', [VFD_DOTS.x, VFD_DOTS.y], box(VFD_DOTS.w, VFD_DOTS.h, VFD_GLASS.height + 0.05, '#9aa5a0'), 0, 'B'),
  // what the rear photo shows, as KiCad models of the same packages
  vis('IC6', P.IC6, kicad('Package_QFP.3dshapes/LQFP-128_14x20mm_P0.5mm.step')),
  vis('IC7', P.IC7, kicad('Package_SO.3dshapes/TSOP-I-48_18.4x12mm_P0.5mm.step'), 90),
  vis('IC1', P.IC1, kicad('Package_SO.3dshapes/SOIC-16_3.9x9.9mm_P1.27mm.step'), 90),
  vis('IC2', P.IC2, kicad('Package_SO.3dshapes/SOIC-8_3.9x4.9mm_P1.27mm.step'), 90),
  vis('IC5', P.IC5, kicad('Package_SO.3dshapes/SOIC-8_3.9x4.9mm_P1.27mm.step')),
  vis('IC9', P.IC9, box(2.9, 1.6, 1.1, '#202020')),
  vis('IC10', P.IC10, box(2.9, 1.6, 1.1, '#202020')),
  vis('IC12', P.IC12, box(4.4, 6.5, 1.1, '#202020')),
  vis('X1', P.X1, kicad('Crystal.3dshapes/Crystal_SMD_3225-4Pin_3.2x2.5mm.step')),
  vis('L1', P.L1, kicad('Inductor_SMD.3dshapes/L_TDK_SLF7045.step')),
  vis('L3', P.L3, kicad('Inductor_SMD.3dshapes/L_TDK_SLF7045.step')),
  vis('L2', P.L2, kicad('Inductor_SMD.3dshapes/L_Bourns-SRN4018.step')),
  vis('C36', P.C36, kicad('Capacitor_SMD.3dshapes/CP_Elec_8x10.step')),
  vis('SW1', P.SW1, kicad('Button_Switch_SMD.3dshapes/SW_DIP_SPSTx08_Slide_KingTek_DSHP08TS_W7.62mm_P1.27mm.step'), 90),
]

export default (
  <PCB name="vfd" rev="GU256X128C-3900" silkRefs={false} stackup={twoLayer({ thickness: VFD_THICKNESS })}>
    <path layer="Edge.Cuts" d={rect(BOARD_W, BOARD_H)} />
    {HOLES.map(([x, y], i) => <Place part={MOUNT_HOLES[i]} at={`${x} ${y}`} />)}

    <J4 at={`${CN4_PIN1[0]} ${CN4_PIN1[1]}`} />
    <J1 at={`${CN1_AT[0]} ${CN1_AT[1]} 90deg`} />

    {BODIES.map(b => <Place part={b.part} at={b.at} />)}
    {VISUALS.map(v => <Place part={v.part} at={v.at} side={v.side} />)}

    {/* the VFD's own copper joins CN4's GND pins and its V5 pins */}
    {route(J4[9], J4[11]).width(0.3).Z()}
    {route(J4[11], J4[13]).width(0.3).Z()}
    {route(J4[13], J4[14]).width(0.3).Z()}
    {route(J4[15], J4[16]).width(0.3).Z()}

    <text layer="F.SilkS" at="80 63.6" size={1.5}>GU256X128C-3900</text>
  </PCB>
)
