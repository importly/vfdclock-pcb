// Footprints for parts JLCPCB places, each drawn in JLCPCB's own library frame for its LCSC number:
// the same origin and the same 0 deg as JLCPCB's (EasyEDA) footprint. cpl.csv gives each part's origin
// and rotation (pcb.tsx: cpl origin 'footprint'), so JLCPCB places them as drawn with no corrections.
// The copper is pcbjs's library footprint (KiCad 9 land patterns), only turned and shifted into that frame.
// Each is placed at the rotation that puts its pads where the library footprint had them.
//
// A model's `rotate` z runs clockwise, as in KiCad; its `offset` is in the 3D frame, y up.
import { defineFootprint, type FootprintProps } from '@pcbjs/core'

const SILK = 'F.SilkS'
const FAB = 'F.Fab'
const CRTYD = 'F.CrtYd'

// ---------------------------------------------------------------- USB-C, HRO TYPE-C-31-M-12, C165948
// pcbjs's USBC('full16'), its origin moved to JLCPCB's: the centre of the pad field, 1.571 mm from the
// body centre towards the signal row (JLCPCB's signal row is at y -2.474, pcbjs's at -4.045).
// Mouth at +y. Placed at 270deg with the mouth out of the left edge, as before.
/** JLCPCB's origin from the connector body's centre, towards the signal row (mm). */
export const USBC_JLC_SHIFT = 1.571
const S = USBC_JLC_SHIFT
const USB16: [string, string, number, number][] = [
  ['A1', 'GND', -3.25, 0.6], ['A4', 'VBUS', -2.45, 0.6], ['B8', 'SBU2', -1.75, 0.3], ['A5', 'CC1', -1.25, 0.3],
  ['B7', 'DN', -0.75, 0.3], ['A6', 'DP', -0.25, 0.3], ['A7', 'DN', 0.25, 0.3], ['B6', 'DP', 0.75, 0.3],
  ['A8', 'SBU1', 1.25, 0.3], ['B5', 'CC2', 1.75, 0.3], ['B4', 'VBUS', 2.45, 0.6], ['B1', 'GND', 3.25, 0.6],
]
const USB_SHELL: [number, number, number, number][] = [[-4.32, -3.13, 2.1, 1.7], [4.32, -3.13, 2.1, 1.7], [-4.32, 1.05, 1.6, 1.2], [4.32, 1.05, 1.6, 1.2]]

function UsbC16Footprint({ children, ...rest }: FootprintProps) {
  return (
    <footprint id="vfdclock:USB_C_HRO_TYPE-C-31-M-12_JLC" value="TYPE-C-31-M-12" height={3.26}
      model={{ file: 'lcsc:C165948', offset: [0, -1.06 - S, 0], rotate: [0, 0, 180] }} {...rest}>
      {USB16.map(([num, name, x, w]) => <pad num={num} name={name} at={`${x} ${-4.045 + S}`} shape="roundrect" size={[w, 1.45]} />)}
      {USB_SHELL.map(([x, y, len, dl], i) => (
        <pad num={`S${i + 1}`} name="SHIELD" at={`${x} ${y + S}`} shape="oval" size={[1.0, len]} drill={[0.6, dl]} type="tht" />
      ))}
      {[-2.89, 2.89].map(x => <pad num="" at={`${x} ${-2.6 + S}`} shape="circle" size={0.65} drill={0.65} type="npth" />)}
      <rect layer={FAB} x={-4.47} y={-3.65 + S} w={8.94} h={7.3} width={0.1} />
      <rect layer={CRTYD} x={-5.32} y={-0.56 - 4.71 + S} w={10.64} h={9.42} width={0.05} />
      <path layer={SILK} d={`M -4.57 ${-1.805 + S} V ${-0.025 + S}`} width={0.15} />
      <path layer={SILK} d={`M 4.57 ${-1.805 + S} V ${-0.025 + S}`} width={0.15} />
      {children}
    </footprint>
  )
}

export const UsbC16 = defineFootprint(UsbC16Footprint, {
  pins: ['GND', 'VBUS', 'CC1', 'CC2', 'DP', 'DN', 'SBU1', 'SBU2', 'SHIELD'],
  pads: ['A1', 'A4', 'A5', 'A6', 'A7', 'A8', 'B1', 'B4', 'B5', 'B6', 'B7', 'B8', 'S1', 'S2', 'S3', 'S4'],
  prefix: 'J',
})

// ---------------------------------------------------------------- USBLC6-2SC6, SOT-23-6, C7519
// pcbjs's SOT23(6) turned into JLCPCB's frame: pins along x, pin 1 at bottom left, 1-2-3 along the
// bottom, 4-5-6 back along the top. Placed at 270deg it stands as SOT23(6) does: pin 1 top left.
// I/O1 on pads 1 and 6, I/O2 on 3 and 4.
const SOT6_PADS: [string, string, number, number][] = [
  ['1', 'IO1', -0.95, 1.1375], ['2', 'GND', 0, 1.1375], ['3', 'IO2', 0.95, 1.1375],
  ['4', 'IO2', 0.95, -1.1375], ['5', 'VBUS', 0, -1.1375], ['6', 'IO1', -0.95, -1.1375],
]

function Usblc6Footprint({ children, ...rest }: FootprintProps) {
  return (
    <footprint id="vfdclock:SOT-23-6_JLC" value="USBLC6-2SC6" height={1.1}
      // LCSC's model stands as SOT23(6) does; turned 90 deg counter-clockwise into this frame
      model={{ file: '../models/SOT-23-6_L2.9-W1.6-H1.5-LS2.8-P0.95.step', rotate: [0, 0, -90] }} {...rest}>
      {SOT6_PADS.map(([num, name, x, y]) => <pad num={num} name={name} at={`${x} ${y}`} shape="roundrect" size={[0.6, 1.325]} />)}
      <rect layer={FAB} x={-1.45} y={-0.8} w={2.9} h={1.6} width={0.1} />
      <rect layer={CRTYD} x={-1.7} y={-2.05} w={3.4} h={4.1} width={0.05} />
      <path layer={SILK} d="M -1.55 -0.9 V 0.9" width={0.15} />
      <path layer={SILK} d="M 1.55 -0.9 V 0.9" width={0.15} />
      <path layer={SILK} d="M -1.15 2.1 L -0.75 2.1 L -0.95 2.4 Z" width={0.1} fill />
      {children}
    </footprint>
  )
}

export const Usblc6 = defineFootprint(Usblc6Footprint, {
  pins: ['IO1', 'GND', 'IO2', 'VBUS'],
  pads: ['1', '2', '3', '4', '5', '6'],
  prefix: 'U',
})

// ---------------------------------------------------------------- AMS1117-3.3, SOT-223, C6186
// pcbjs's SOT223 (KiCad SOT-223-3_TabPin2) turned 180 deg into JLCPCB's frame: pins 1-3 on the right
// with pin 1 at the bottom, the tab (pad 4, on pin 2) on the left. Placed at 180deg it stands as SOT223.
const SOT223_PADS: [string, string, number, number, number, number][] = [
  ['1', 'GND', 3.15, 2.3, 2, 1.5], ['2', 'VOUT', 3.15, 0, 2, 1.5], ['3', 'VIN', 3.15, -2.3, 2, 1.5], ['4', 'VOUT', -3.15, 0, 2, 3.8],
]

function Ams1117Footprint({ children, ...rest }: FootprintProps) {
  return (
    <footprint id="vfdclock:SOT-223-3_TabPin2_JLC" value="AMS1117-3.3" height={1.8}
      // LCSC's model stands as SOT223 does; turned 180 deg into this frame
      model={{ file: '../models/SOT-223-4P_L6.5-W3.5-H1.6-LS7.0-P2.30.step', rotate: [0, 0, 180] }} {...rest}>
      {SOT223_PADS.map(([num, name, x, y, w, h]) => <pad num={num} name={name} at={`${x} ${y}`} shape="roundrect" size={[w, h]} />)}
      <rect layer={FAB} x={-1.75} y={-3.25} w={3.5} h={6.5} width={0.1} />
      <rect layer={CRTYD} x={-4.4} y={-3.5} w={8.8} h={7.0} width={0.05} />
      <rect layer={SILK} x={-1.85} y={-3.35} w={3.7} h={6.7} width={0.15} />
      <path layer={SILK} d="M 4.5 2.1 L 4.5 2.5 L 4.8 2.3 Z" width={0.1} fill />
      {children}
    </footprint>
  )
}

export const Ams1117 = defineFootprint(Ams1117Footprint, {
  pins: ['GND', 'VOUT', 'VIN'],
  pads: ['1', '2', '3', '4'],
  prefix: 'U',
})
