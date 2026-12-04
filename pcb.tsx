// vfdclock ESP32-S3 VFD carrier, rev 0.3 (WROOM): a backpack the size of the Noritake GU256X128C-3900,
// on the VFD's own M3 holes, with a bare ESP32-S3-WROOM-1 module instead of the devkit. Every part sits
// on the top face, the outside of the stack, behind a clear back.
// Frame: mm, origin at the top-left corner, x right, y down; the top view is the VFD's rear view, the
// top edge is the VFD's I/O-hole edge. Shared geometry: lib/frame.ts. Nets and parts: pcb.sch.ts.
// Top middle: the module, antenna up over a notch in the top edge. Right: U1 and U2 beside J2 and
// the power corner. Left: the 3.3 V regulator and buttons along the top, the expansion header J8 and
// the two sensor breakouts down the left side, USB-C low on the left edge.
import PCB from '@pcbjs/fab/JLCPCB/2-Layer'
import { Place, keepout, pour, reference, route, stitch, via } from '@pcbjs/core'
import { MountingHole, circle } from '@pcbjs/lib'
import * as sch from './pcb.sch'
import {
  C1, C2, C3, C4, C5, C6, C7, C8, C9, D1, D2, D3, GND, J1, J2, J5, J8, R1, R5, R6, R7, R8, R_RDY1, R_RDY2,
  RDY, SW1, SW2, TP1, TP2, TP3, TP4, TP5, TP6, TP7, U1, U2, U3, U4, U5, U6, U7, V5, VFD_WR,
  C10, C11, C12, J9, LS1, R9, U8, U9,
} from './pcb.sch'
import {
  ANT_NOTCH, BOARD_H, BOARD_W, BREAKOUT_GAP, BREAKOUT_TAIL, C1_HEIGHT, CARRIER_HOLE_D, HOLES, IDC_PITCH, J2_AT,
  NOTCH, STANDOFF_CLEAR_D, STANDOFF_LEN, THT_TAIL, VFD_THICKNESS, WROOM_AT,
} from './lib/frame'
import { GPIO, WROOM_PADS } from './lib/pinout'
import { JACK_FRONT } from './lib/barrelJack'
import { BOX_ROW } from './lib/boxHeader'
import { WROOM_JLC_DY } from './lib/esp32s3Wroom1'
import { USBC_JLC_SHIFT } from './lib/jlcParts'
import { centred, modelBody } from './lib/modelBody'
import { VFD_VISUAL } from './lib/vfdVisual'

// ---------------------------------------------------------------- outline: VFD size, antenna notch at the top, CN4 notch at the right
const N = NOTCH
const A = ANT_NOTCH
const OUTLINE =
  `M 0 0 H ${A.x0} V ${A.depth - A.r} A ${A.r} ${A.r} 0 0 0 ${A.x0 + A.r} ${A.depth} ` +
  `H ${A.x1 - A.r} A ${A.r} ${A.r} 0 0 0 ${A.x1} ${A.depth - A.r} V 0 ` +
  `H ${BOARD_W} V ${N.y0} H ${N.x + N.r} A ${N.r} ${N.r} 0 0 0 ${N.x} ${N.y0 + N.r} ` +
  `V ${N.y1 - N.r} A ${N.r} ${N.r} 0 0 0 ${N.x + N.r} ${N.y1} H ${BOARD_W} V ${BOARD_H} H 0 Z`
/** H1..H4, the M3 holes on the VFD's own hole pattern. */
const MOUNT_HOLES = HOLES.map((_, i) => MountingHole(CARRIER_HOLE_D)({ ref: `H${i + 1}` }))

// ---------------------------------------------------------------- placement anchors
// U1 and U2 stand beside J2, pin 1 at the top: A column (inputs) on the left, B column (outputs)
// facing J2. U1's A column takes the bus top-down D7..D0; U2's A1 takes /WR below it.
const U1_P1: [number, number] = [89.0, 4.5]
const U2_P1: [number, number] = [89.0, 33.0]
// The sensor breakouts' header rows, pin 1 (VIN) at the left; each board stands up from its header.
const U3_P1: [number, number] = [21.62, 28.74]
const U4_P1: [number, number] = [21.62, 53.32]
// J8 near the left edge, pins pointing at it and ending 0.4 mm inside it (tips 10.04 mm from the pads);
// pad 1 at the bottom. The sensors stand clear to its right.
const J8_P1: [number, number] = [10.45, 27.78]
const J2_PIN1_Y = J2_AT[1] - 3.5 * IDC_PITCH
const j2y = (pin: number) => J2_PIN1_Y + Math.floor((pin - 1) / 2) * IDC_PITCH
const C1_C: [number, number] = [110.5, 43.5]
const SILK = 'F.SilkS'
/** Every silk text is Fira Code Bold (fonts/, OFL), thickened where a stroke would print under 0.15 mm. */
const FONT = 'fira'
const TOP = ['F.Cu'] as const
const BOTH = ['B.Cu', 'F.Cu'] as const

// The V5 copper from the jack to J2 pins 15/16, C1 and C2: a solid zone, far wider than 2 mm.
const V5_ZONE = 'M 104.3 30.9 H 119.4 V 51.2 H 104.3 Z'
// /WR comes from U2 on B.Cu and up through this via, then threads J2's odd column like the bus.
const WR_VIA = via(VFD_WR, `102.2 ${j2y(9) + IDC_PITCH / 2}`)
const pin = (name: (typeof WROOM_PADS)[number]) => U5[name]

// ---------------------------------------------------------------- hand-drawn lanes
// The 3.3 V bus leaves the module's bottom pads straight down, runs right in a lane per bit, rises
// beside U1 and turns into its A column: D7 innermost (top lane, first riser, A1), D0 outermost.
const LANE = 0.635
const BUS_LANE_Y = 28.0 // D7's lane
const BUS_RISER_X = 76.2 // D7's riser
const uA = (n: number) => U1_P1[1] + n * IDC_PITCH // U1 An, and Bn one pitch lower
/** U1's pin An or Bn, channel n from 1 to 8. */
const u1 = (side: 'A' | 'B', n: number) => U1[`${side}${n}` as `${'A' | 'B'}${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`]
// The 5 V bus from U1's B column to J2. J2's even pads sit behind the odd ones, so an even bit runs
// between two odd pads, jogs up in the gap between the columns, and enters its pad from the left.
// Bits that drop keep their verticals right to left, bits that climb left to right: no crossings.
const B_X = [101.0, 100.2, 99.4, 98.6, 98.6, 99.4, 100.2, 101.0]
const J2_GAP_X = J2_AT[0]
// Expansion lanes leave the module's left pads and drop to J8 at x 15.0 + 0.7 per bit; I2C drops at
// the sensor headers; USB runs down at x 41 and along the bottom to the clamp.
const EXP_X = (k: number) => 15.0 + 0.7 * k
const USB_X = 41.0

// [x, y, w, h, height]: header pins and leads below the carrier, checked against the VFD's rear parts.
const TAILS: [number, number, number, number, number][] = [
  [C1_C[0], C1_C[1], 7, 2, THT_TAIL],
  [85.08, 61.5, 12.7, 2, THT_TAIL], // J9's pins
  [U3_P1[0] + 5.08, U3_P1[1], 12.7, 2, BREAKOUT_TAIL],
  [U4_P1[0] + 5.08, U4_P1[1], 12.7, 2, BREAKOUT_TAIL],
]
/** X1..X3: bodies with no pads, centred on their place: solder tails of top-side THT parts, below the carrier. */
const TAIL_BODIES = TAILS.map(([, , w, h, height], i) =>
  modelBody('carrier:THT-tails', centred(w, h))({ ref: `X${i + 1}`, height, model: { kind: 'ic', w, h, height, color: '#9a9a9a' } }))
/**
 * An Adafruit breakout's board, as Adafruit's own model, on its header: the same frame as the header row
 * (pin 1 at the origin, pins down +y). The model's frame is the Eagle board's (header pin 1 at
 * (7.62, 2.54), the board running +y away from the header), so it turns -90 and lies flush on the
 * carrier (BREAKOUT_GAP). The F.Fab box is the board, w along the header row and h away from it.
 */
const breakoutBody = (value: string, file: string, w: number, h: number) =>
  modelBody('carrier:Adafruit-breakout', { x: -2.54, y: -7.62, w: h, h: w })(value, { model: { file, rotate: [0, 0, 90], offset: [-2.54, 7.62, BREAKOUT_GAP] } })
const X6 = breakoutBody('Adafruit 4829 SGP40', './models/adafruit-4829-sgp40.step', 25.4, 17.78)
const X7 = breakoutBody('Adafruit 5190 SCD-41', './models/adafruit-5187-scd4x.step', 25.4, 22.86)

/** Corner radius of the hand-drawn routes (mm); pcbjs shrinks it where a leg is too short. */
const CORNER_R = 1.5

// J8 labels, top to bottom (pad 8 at the top).
const J8_LABELS = ['3V3', 'G', '4', '5', '6', '7', '15', '16']

// Part refs as Fira Code text. pcbjs draws its own refs only in its stroke font, so silkRefs is off and
// these sit where pcbjs had placed them: [ref, x, y, rotation, size]. A label does not follow its part.
const REF_LABELS: [string, number, number, number, number][] = [
  ['C9', 45.624, 5.525, 0, 1], ['C7', 49.3, 5.525, 0, 1], ['D3', 19.976, 61.375, 0, 1], ['D2', 25.976, 61.375, 0, 1],
  ['C6', 28.5, 8.858, 90, 1], ['J1', 124.25, 53.69, 0, 1.2], ['U5', 61.971, 28.14, 0, 1.2], ['J2', 105.51, 23.161, 90, 1.2],
  ['J8', 6.094, 30.44, 0, 1.2], ['C1', 110.671, 49.64, 0, 1.2], ['C2', 104.3, 36.825, 0, 1], ['J5', 9.16, 50.971, 90, 1.2],
  ['C4', 101.775, 35.524, 90, 1], ['C5', 13.825, 6, 90, 1], ['C8', 39, 6.925, 0, 1], ['R_RDY2', 82.73, 33.524, 90, 1],
  ['R_RDY1', 84.452, 25.38, 90, 1], ['R5', 9.476, 60.825, 0, 1], ['R7', 43.675, 9.424, 90, 1], ['U6', 15.825, 59.524, 90, 1],
  ['R1', 104.825, 53.381, 90, 1], ['U1', 92.948, 2.09, 0, 1.2], ['U2', 92.776, 30.59, 0, 1.2], ['U7', 21.971, 1.61, 0, 1.2],
  ['C3', 102, 2.225, 0, 1], ['D1', 110.619, 52.825, 0, 1], ['R8', 50.525, 30.024, 90, 1], ['R6', 11.476, 41.525, 0, 1],
  // speaker, amp, light sensor and radar header, where pcbjs's placer put them
  ['C11', 73.5, 51.166, 90, 1], ['C12', 75.5, 51.166, 90, 1], ['U9', 70, 52.125, 0, 1], ['C10', 58.666, 41.2, 0, 1],
  ['U8', 61.976, 35.525, 0, 1], ['R9', 72.5, 60.175, 0, 1], ['LS1', 60.143, 57.84, 0, 1.2], ['J9', 77.455, 61.452, 90, 1],
]

export default (
  <PCB
    name="vfdclock-carrier"
    rev="0.3"
    schematic={sch}
    fonts={{ [FONT]: { file: './fonts/FiraCodeNerdFont-Bold.ttf' } }}
    silkRefs={false}
    // cpl.csv gives each part's own origin: the JLCPCB-placed parts are drawn in JLCPCB's frames
    cpl={{ origin: 'footprint' }}
    // every hand-drawn corner rounded, CORNER_R on the centre line
    classes={{
      sig: { width: 0.25, corner: CORNER_R },
      v33: { width: 0.5, corner: CORNER_R },
      power: { width: 0.8, corner: CORNER_R },
      gnd: { width: 0.6, corner: CORNER_R },
    }}
  >
    <path layer="Edge.Cuts" d={OUTLINE} />
    {HOLES.map(([x, y], i) => <Place part={MOUNT_HOLES[i]} at={`${x} ${y}`} />)}

    {/* ---------------------------------------------------------------- the module and its support */}
    <U5 at={`${WROOM_AT[0]} ${WROOM_AT[1] + WROOM_JLC_DY}`} />
    <U7 at="22 6 180deg" />
    <C5 at="15.5 6 90deg" />
    <C6 at="28.5 6 90deg" />
    <C9 at="45.6 7.2" />
    <C7 at="49.3 7.2" />
    <TP5 at="36.0 8.4" />
    <R7 at="42.0 9.4 90deg" />
    <C8 at="39.0 8.6" />
    <SW1 at="33.5 3.6" ref:at={false} />
    <SW2 at="80.0 44.0" ref:at={false} />
    <TP6 at="74.2 11.3" />
    <TP7 at="74.2 13.4" />
    <R8 at="52.2 30.0 90deg" />

    {/* ---------------------------------------------------------------- USB-C, low on the left edge */}
    <J5 at={`${3.0 + USBC_JLC_SHIFT} 51.0 270deg`} />
    <U6 at="13.0 59.5 270deg" />
    <R5 at="9.5 62.5" />
    <R6 at="11.5 43.2" />
    <D3 at="20.0 63.3 180deg" />
    <D2 at="26.0 63.3" />

    {/* ---------------------------------------------------------------- expansion and sensors, down the left side */}
    <J8 at={`${J8_P1[0]} ${J8_P1[1]} 180deg`} />
    <U3 at={`${U3_P1[0]} ${U3_P1[1]} 90deg`} />
    <U4 at={`${U4_P1[0]} ${U4_P1[1]} 90deg`} />
    <X6 at={`${U3_P1[0]} ${U3_P1[1]} 90deg`} />
    <X7 at={`${U4_P1[0]} ${U4_P1[1]} 90deg`} />

    {/* ---------------------------------------------------------------- level shifters */}
    <U1 at={`${U1_P1[0]} ${U1_P1[1]}`} />
    <C3 at={`${U1_P1[0] + 10.5} ${U1_P1[1]}`} />
    <U2 at={`${U2_P1[0]} ${U2_P1[1]}`} />
    <C4 at={`${U2_P1[0] + 10.5} ${U2_P1[1]} 270deg`} />
    <R_RDY1 at="84.5 30.0 90deg" />
    <R_RDY2 at="84.5 33.5 270deg" />

    {/* ---------------------------------------------------------------- below the bus: alarm speaker, light sensor, radar header */}
    <LS1 at="60 50" />
    <U9 at="70 55" />
    <C11 at="73.5 54.5 90deg" />
    <C12 at="75.5 54.5 90deg" />
    <R9 at="72.5 58.5" />
    <U8 at="62 38" />
    <C10 at="62 41.2" />
    <J9 at="80 61.5 90deg" />
    {['5V', 'G', 'TX', 'RX', 'OUT'].map((l, i) => <text layer={SILK} font={FONT} thicken at={`${80 + i * 2.54} 59.5`} size={0.8}>{l}</text>)}
    <TP3 at="86.6 31.8" />
    <TP4 at="99.6 40.6" />

    {/* ---------------------------------------------------------------- power corner */}
    {/* VFD connector beside the notch, oriented as CN4: key slot -x, pin 1 at -y, odd pins -x */}
    <J2 at={`${J2_AT[0]} ${J2_AT[1]} 270deg`} thermal={{ 9: 'solid', 11: 'solid', 13: 'solid', 14: 'solid' }} />
    <C1 at={`${C1_C[0] - 2.5} ${C1_C[1]}`} />
    <C2 at="104.3 38.5 180deg" />
    {/* barrel jack, opening on the right edge */}
    <J1 at={`${BOARD_W + 0.3 - JACK_FRONT} 48.0`} thermal={{ 2: 'solid', 3: 'solid' }} />
    <R1 at="106.5 53.5 270deg" />
    <D1 at="110.5 54.5" />
    <TP1 at="106.5 58.0" />
    <TP2 at="110.5 58.0" />
    {TAILS.map(([x, y], i) => <Place part={TAIL_BODIES[i]} at={`${x} ${y}`} side="B" />)}

    {/* ---------------------------------------------------------------- power, drawn first */}
    {/* V5 to U1: from C1 up under J2 on B.Cu, along the top edge, down to C3 */}
    {route(C1[1], C3[1]).width(0.8).layer('B.Cu').V(38.2).H(113.6).V(2.6).H(U1_P1[0] + 10.5).Z()}
    {route(U1.VCC, C3[1]).width(0.8).Z()}
    {route(U1.VCC, U1.DIR).Z()}
    {/* V5 to U2: DIR to VCC across the chip, VCC through C4 straight into the zone */}
    {route(U2.DIR, U2.VCC).width(0.8).Z()}
    {route(U2.VCC, C4[1]).width(0.8).Z()}
    {route(C4[1], '105.0 33.0').width(0.8).Z()}
    {route(R1[1], C1[1]).width(0.8).V(46.6).Z()}
    {route(TP1[1], R1[1]).layers([...TOP])}
    {/* V5 to D2 and the module's supply: down from TP1 and along the bottom edge */}
    {route(TP1[1], D2.A).width(0.8).V(65.0).H(27.65).Z()}
    {/* V5_SYS: D2 and D3 share a cathode node; a B.Cu trunk climbs the left side to U7 */}
    {route(D3.K, D2.K).width(0.8).Z()}
    {route(D2.K, U7.VIN).width(0.8).H(23.0).V(61.9).via('B.Cu').V(56.4).H(17.0).V(8.3).via('F.Cu').Z()}
    {route(C5[1], U7.VIN).layers([...TOP])}

    {/* ---------------------------------------------------------------- the display bus */}
    {GPIO.D.map((io, k) => route(pin(io), u1('A', 8 - k))
      .V(BUS_LANE_Y + (7 - k) * LANE).H(BUS_RISER_X + (7 - k) * LANE).V(uA(8 - k)).Z())}
    {B_X.map((x, i) => {
      const n = i + 1
      const src = route(u1('B', n), J2[n]).H(x)
      return n % 2 === 1
        ? src.V(j2y(n)).Z()
        : src.V(j2y(n) + IDC_PITCH / 2).H(J2_GAP_X).V(j2y(n)).Z()
    })}
    {/* /WR: straight down from pad 15, right under the bus into U2 A1; out of B1 on B.Cu to the via */}
    {route(pin(GPIO.WR), U2.A1).V(uA(1) + U2_P1[1] - U1_P1[1]).Z()}
    {route(R8[1], pin(GPIO.WR)).layers([...TOP])}
    {route(U2.B1, WR_VIA).layer('B.Cu').V(36.8).H(102.2).Z()}
    {WR_VIA}
    {route(WR_VIA, J2[10]).layer('F.Cu').H(J2_GAP_X).V(j2y(10)).Z()}
    {route(TP4[1], U2.B1).H(97.9).V(38.08).Z()}
    {/* RDY: down from pad 17 under the bus, up past TP3, through the divider, between U1 and U2 to J2 */}
    {route(pin(GPIO.RDY), TP3[1]).V(34.0).H(82.6).V(31.8).Z()}
    {route(R_RDY1[1], R_RDY2[1]).Z()}
    {route(TP3[1], J2[12]).H(102.2).V(j2y(11) + IDC_PITCH / 2).H(J2_GAP_X).V(j2y(12)).Z()}
    {/* BOOT: under the bus on B.Cu */}
    {route(pin(GPIO.BOOT), SW2[1]).H(73.6).via('B.Cu').V(42.125).H(75.6).via('F.Cu').Z()}

    {/* ---------------------------------------------------------------- module support */}
    {route(U7.VOUT, C6[1]).layers([...TOP])}
    {route(U7.VOUT, C9[1]).layers([...TOP])}
    {route(C9[1], C7[1]).layers([...TOP])}
    {route(C7[1], pin('3V3')).layers([...TOP])}
    {route(R7[2], pin('3V3')).layers([...TOP])}
    {route(TP5[1], R7[2]).layers([...TOP])}
    {route(pin('EN'), R7[1]).layers([...TOP])}
    {route(R7[1], C8[1]).layers([...TOP])}
    {route(C8[1], SW1.A).layers([...BOTH])}
    {/* pads of one pin, joined in copper: the buttons' two A pads, the LDO tab, USB-C's flipped D+/D- */}
    {[SW1, SW2].map(sw => route(sw[1], sw[2]).layers([...TOP]))}
    {route(U7[2], U7[4]).layers([...TOP])}
    {route(J5.A6, J5.B6).layers([...BOTH])}
    {route(J5.A7, J5.B7).layers([...BOTH])}
    {route(pin('TXD0'), TP6[1]).layers([...TOP])}
    {route(pin('RXD0'), TP7[1]).layers([...TOP])}

    {/* 3V3: the sensors' VIN pins in one straight drop, fed on B.Cu from U7's tab; J8 and the pull-ups */}
    {route(U3[1], U4[1]).Z()}
    {route(U3[1], U7[4]).layer('B.Cu').V(10.5).via('F.Cu').H(25.15).Z()}
    {route(C6[1], J8[8]).layers([...BOTH])}
    {route(TP5[1], R8[2]).layers([...BOTH])}
    {route(R8[2], R_RDY1[2]).layers([...BOTH])}

    {/* ---------------------------------------------------------------- USB */}
    {/* the lanes: left out of pads 13/14, down at x 41, along the bottom into the clamp's outputs */}
    {route(pin(GPIO.USB_DN), U6[6]).H(USB_X).V(58.55).Z()}
    {route(pin(GPIO.USB_DP), U6[4]).H(USB_X + LANE).V(60.45).Z()}
    {/* through the clamp: in on pads 1 and 3, out on 6 and 4, each pair also joined under the chip */}
    {route(U6[1], U6[6]).Z()}
    {route(U6[3], U6[4]).Z()}
    {route(J5.DN, U6[1]).layers([...BOTH])}
    {route(J5.DP, U6[3]).layers([...BOTH])}
    {route(U6.GND, R5[2]).layers([...TOP])}
    {route(R5[2], '10.48 64.4').Z()}
    {via(GND, '10.48 64.4')}
    {route(J5.A4, J5.B4).width(0.8).layers([...BOTH])}
    {route(J5.CC1, R5[1]).layers([...BOTH])}
    {route(J5.CC2, R6[1]).layers([...BOTH])}
    {route(J5.VBUS, D3.A).width(0.8).layers([...BOTH])}
    {route(U6.VBUS, D3.A).width(0.8).H(15.9).via('B.Cu').V(61.8).H(18.35).via('F.Cu').Z()}

    {/* ---------------------------------------------------------------- I2C, expansion */}
    {/* SCL and SDA: left out of pads 10/11, straight down through both sensor headers */}
    {route(pin(GPIO.SCL), U3[4]).H(U3_P1[0] + 3 * IDC_PITCH).Z()}
    {route(pin(GPIO.SDA), U3[5]).H(U3_P1[0] + 4 * IDC_PITCH).Z()}
    {route(U3[4], U4[4]).Z()}
    {route(U3[5], U4[5]).Z()}
    {/* expansion: left out of pads 4-9, down beside J8, into its pads; the top lane takes the top pad */}
    {GPIO.EXP.map((io, k) => route(pin(io), J8[6 - k]).H(EXP_X(k)).V(J8_P1[1] - (5 - k) * IDC_PITCH).Z())}
    {route(R1[2], D1.A).layers([...TOP])}

    {/* ---------------------------------------------------------------- the speaker amp, light sensor and radar header: routed by the router */}
    {[
      route(pin(GPIO.I2S_BCLK), U9.BCLK), route(pin(GPIO.I2S_LRCLK), U9.LRCLK), route(pin(GPIO.I2S_DIN), U9.DIN),
      route(pin(GPIO.AMP_SD), R9[1]), route(R9[2], U9.SD_MODE),
      route(U9.OUTP, LS1.P), route(U9.OUTN, LS1.N),
      route(pin(GPIO.RADAR_TX), J9[3]), route(pin(GPIO.RADAR_RX), J9[4]), route(pin(GPIO.RADAR_OUT), J9[5]),
      route(U8.SCL, pin(GPIO.SCL)), route(U8.SDA, pin(GPIO.SDA)), route(U8.VDD, C10[1]), route(C10[1], R8[2]),
    ].map(r => r.layers([...BOTH]))}
    {route(U9.VDD, C11[1]).layers([...TOP])}
    {/* the amp's own pins: VDD 7 and 8 together, the GND pins into the exposed pad */}
    {route(U9[7], U9[8]).layers([...TOP])}
    {(['3', '11', '15'] as const).map(p => route(U9[p], U9[17]).width(0.25).Z())}
    {route(C11[1], C12[1]).layers([...TOP])}
    {/* V5 for the amp and the radar, down from the bottom-edge V5 run */}
    {route(C12[1], '75.5 65').width(0.8).Z()}
    {route(J9[1], '80 65').width(0.8).Z()}

    {/* J2's GND return: each odd GND pad gets a 0.8 mm stub to two vias, 13 and 14 are bridged */}
    {[9, 11, 13].map(p => [
      route(J2[p], `103.2 ${j2y(p)}`).width(0.8).Z(),
      via(GND, `103.2 ${j2y(p)}`),
      via(GND, `104.3 ${j2y(p)}`),
    ])}
    {route(J2[13], J2[14]).width(0.8).Z()}
    {via(GND, `${J2_AT[0]} ${j2y(13) + IDC_PITCH / 2}`)}

    {/* ---------------------------------------------------------------- pours */}
    {pour(V5, 'F.Cu', V5_ZONE, { priority: 1, connect: 'solid' })}
    {pour(GND, 'F.Cu', `M 0 0 H ${BOARD_W} V ${BOARD_H} H 0 Z`)}
    {pour(GND, 'B.Cu', `M 0 0 H ${BOARD_W} V ${BOARD_H} H 0 Z`)}
    {stitch(GND, { pitch: 6, padClearance: 0.5 })}
    {HOLES.map(([x, y]) => keepout(circle(STANDOFF_CLEAR_D, x, y)))}
    {/* no vias under the flush-mounted breakouts: their undersides sit on the carrier's solder mask */}
    {keepout('M 14.0 13.499999999999996 H 39.400000000000006 V 31.279999999999998 H 14.0 Z', { tracks: false, pours: false })}
    {keepout('M 14.0 33.0 H 39.400000000000006 V 55.86 H 14.0 Z', { tracks: false, pours: false })}

    {/* the stack: the VFD 15 mm below on M3 standoffs */}
    {/* refs/vfd checks the fit and draws the outline; lib/vfdVisual draws the display in its own colours */}
    {reference('./refs/vfd/pcb.tsx', { at: [0, 0, -(STANDOFF_LEN + VFD_THICKNESS)], show: { bodies: false, opacity: 0 } })}
    {VFD_VISUAL}

    {/* ---------------------------------------------------------------- silk: polarity, pin 1 and pin names only */}
    <circle layer={SILK} cx={C1_C[0]} cy={C1_C[1]} r={5.15} />
    <path layer={SILK} d={`M ${C1_C[0] + 2.3} ${C1_C[1] - 3.98} A 4.6 4.6 0 0 1 ${C1_C[0] + 2.3} ${C1_C[1] + 3.98}`} width={0.6} />
    <text layer={SILK} font={FONT} thicken at={`${C1_C[0] - 3.4} ${C1_C[1] - 2.6}`} size={1.4}>+</text>
    <path layer={SILK} d={`M ${J2_AT[0] - 4.585} ${J2_AT[1] - 9.9} V ${J2_AT[1] - 14.08} H ${J2_AT[0] + 4.585} V ${J2_AT[1] - 9.9}`} />
    <path layer={SILK} d={`M ${J2_AT[0] - 4.585} ${J2_AT[1] + 9.9} V ${J2_AT[1] + 14.08} H ${J2_AT[0] + 4.585} V ${J2_AT[1] + 9.9}`} />
    <path layer={SILK} d={`M 103.0 ${J2_PIN1_Y - 0.8} L 104.5 ${J2_PIN1_Y} L 103.0 ${J2_PIN1_Y + 0.8} Z`} fill />
    {/* J2's pin numbers as the display prints them at CN4: 1 2 over the I/O-edge end, 15 16 under the other,
        each over its column (odd pins on the left), so the ribbon can be checked end to end */}
    <text layer={SILK} font={FONT} thicken at={`${J2_AT[0] - BOX_ROW} ${J2_AT[1] - 15.2}`} size={0.9}>1</text>
    <text layer={SILK} font={FONT} thicken at={`${J2_AT[0] + BOX_ROW} ${J2_AT[1] - 15.2}`} size={0.9}>2</text>
    <text layer={SILK} font={FONT} thicken at={`${J2_AT[0] - BOX_ROW} ${J2_AT[1] + 15.05}`} size={0.9}>15</text>
    <text layer={SILK} font={FONT} thicken at={`${J2_AT[0] + BOX_ROW} ${J2_AT[1] + 15.05}`} size={0.9}>16</text>
    {J8_LABELS.map((l, i) => <text layer={SILK} font={FONT} thicken at={`${J8_P1[0] + 1.45} ${J8_P1[1] - (7 - i) * 2.54}`} size={0.7} anchor="start">{l}</text>)}
    <text layer={SILK} font={FONT} thicken at="106.5 60.0" size={0.8}>5V</text>
    <text layer={SILK} font={FONT} thicken at="110.5 60.0" size={0.8}>GND</text>
    <text layer={SILK} font={FONT} thicken at="86.6 30.1" size={0.8}>RDY</text>
    <text layer={SILK} font={FONT} thicken at="99.6 42.4" size={0.8}>/WR</text>
    <text layer={SILK} font={FONT} thicken at="36.0 10.2" size={0.8}>3V3</text>
    <text layer={SILK} font={FONT} thicken at="74.2 9.6" size={0.7}>TX</text>
    <text layer={SILK} font={FONT} thicken at="74.2 15.1" size={0.7}>RX</text>
    {/* the buttons by their jobs, in place of their refs; RESET sits left of centre, clear of TP5 */}
    <text layer={SILK} font={FONT} thicken at="32.0 7.235" size={1.1}>RESET</text>
    <text layer={SILK} font={FONT} thicken at="80.0 40.4" size={1.1}>BOOT</text>
    <text layer={SILK} font={FONT} thicken at="124.5 41.9" size={0.9}>5V IN</text>
    <text layer={SILK} font={FONT} thicken at="113.5 64.0" size={0.9}>vfdclock r0.3</text>
    {REF_LABELS.map(([ref, x, y, rot, size]) => <text layer={SILK} font={FONT} thicken at={`${x} ${y}${rot ? ` ${rot}deg` : ''}`} size={size}>{ref}</text>)}
  </PCB>
)
