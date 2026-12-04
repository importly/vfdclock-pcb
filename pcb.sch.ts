// vfdclock carrier, WROOM revision: nets and parts. The layout is in pcb.tsx, the shared geometry in
// lib/frame.ts, the module pads, GPIO map and VFD CN4 pinout in lib/pinout.ts.
// Rule from the owner: parts already bought stay through-hole (both SN74AHCT245N, the 1000 uF can,
// the 0.1 uF radials, the barrel jack, the sensor breakouts); everything bought new is SMD and carries
// an LCSC number for JLCPCB assembly. Every part sits on the top face, the outside of the stack.
import { bus, nets, NC, type Net } from '@pcbjs/core'
import { kicadFootprint } from '@pcbjs/kicad'
import { C0805, LED0805, R0805, TactSwitch, TestPad, withPins } from '@pcbjs/lib'
import { BarrelJack10811 } from './lib/barrelJack'
import { BoxHeader2x08 } from './lib/boxHeader'
import { Ams1117, Fs1340, Ltr303, Max98357, UsbC16, Usblc6 } from './lib/jlcParts'
import { ESP32S3Wroom1 } from './lib/esp32s3Wroom1'
import { BreakoutRow } from './lib/headerRow'
import { C1_HEIGHT } from './lib/frame'
import { CN4, GPIO } from './lib/pinout'

// ---------------------------------------------------------------- nets
// power: V5 carries the VFD's 1.1 A (2.2 A at switch-on) on the zone and wide copper;
// these classes size the branches the router lays.
export const { GND, V5, V5_SYS, VBUS, WR, RDY, VFD_WR, SDA, SCL, LED_A, EN, BOOT, USB_DP, USB_DN, CC1, CC2, TXD0, RXD0 } = nets({
  GND: { class: 'gnd' },
  V5: { class: 'power' },
  V5_SYS: { class: 'power' },
  VBUS: { class: 'power' },
  WR: { class: 'sig' },
  RDY: { class: 'sig' },
  VFD_WR: { class: 'sig' },
  SDA: { class: 'sig' },
  SCL: { class: 'sig' },
  LED_A: { class: 'sig' },
  EN: { class: 'sig' },
  BOOT: { class: 'sig' },
  USB_DP: { class: 'sig' },
  USB_DN: { class: 'sig' },
  CC1: { class: 'sig' },
  CC2: { class: 'sig' },
  TXD0: { class: 'sig' },
  RXD0: { class: 'sig' },
})
/** The alarm speaker: I2S from the module, SD_MODE through R9, the bridge-tied speaker outputs. */
export const { I2S_BCLK, I2S_LRCLK, I2S_DIN, AMP_SD, AMP_SDM, SPK_P, SPK_N } = nets({
  I2S_BCLK: { class: 'sig' }, I2S_LRCLK: { class: 'sig' }, I2S_DIN: { class: 'sig' },
  AMP_SD: { class: 'sig' }, AMP_SDM: { class: 'sig' },
  SPK_P: { class: 'sig' }, SPK_N: { class: 'sig' }, // short runs, under 0.5 A: signal width fits the amp's 0.5 mm pitch
})
/** The presence radar's header, named by the radar's own pins: its TX comes in, its RX goes out. */
export const { RADAR_TX, RADAR_RX, RADAR_OUT } = nets({
  RADAR_TX: { class: 'sig' }, RADAR_RX: { class: 'sig' }, RADAR_OUT: { class: 'sig' },
})
/** The 3.3 V rail from U7, net "3V3". */
export const V3V3 = nets({ '3V3': { class: 'v33' } })['3V3']
/** 3.3 V side of the data bus, from the module. */
export const D = bus('D', 8, { class: 'sig' })
/** 5 V side of the data bus, to VFD CN4. */
export const VFD_D = bus('VFD_D', 8, { class: 'sig' })
/** The expansion GPIOs, named by GPIO. */
export const EXP = GPIO.EXP.map(io => nets({ [io]: { class: 'sig' } })[io])

const NET: Record<string, Net> = {
  GND, V5, WR, RDY, VFD_WR,
  ...Object.fromEntries(VFD_D.map((n, i) => [`VFD_D${i}`, n])),
}

// ---------------------------------------------------------------- footprints
// KiCad's library silk is 0.12 mm, under JLCPCB's 0.15 mm; those parts take silk: 'none' and
// pcb.tsx draws their outlines at 0.15 mm.
// KiCad's D10 can model is 10 mm tall; the owned Rubycon 16YXJ1000MT810X16 stands 17.5 mm, so it is stretched in z.
const CapRadial = kicadFootprint('Capacitor_THT:CP_Radial_D10.0mm_P5.00mm', {
  silk: 'none',
  model: { file: 'kicad:Capacitor_THT.3dshapes/CP_Radial_D10.0mm_P5.00mm.step', scale: [1, 1, C1_HEIGHT / 10] },
})
const CapDisc = kicadFootprint('Capacitor_THT:C_Disc_D5.0mm_W2.5mm_P5.00mm', { silk: 'none' })
const SOD123 = withPins(kicadFootprint('Diode_SMD:D_SOD-123', { silk: 'none' }), { 1: 'K', 2: 'A' })
// Right-angle 2.54 mm header at the left edge, pins out past it for Dupont leads.
const HeaderRA8 = kicadFootprint('Connector_PinHeader_2.54mm:PinHeader_1x08_P2.54mm_Horizontal', { prefix: 'J', silk: 'none' })
const DIP20_245 = withPins(kicadFootprint('Package_DIP:DIP-20_W7.62mm', { prefix: 'U', silk: 'none' }),
  ['DIR', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'GND', 'B8', 'B7', 'B6', 'B5', 'B4', 'B3', 'B2', 'B1', 'OE', 'VCC'])

// ---------------------------------------------------------------- body heights above the carrier (mm), for the 3D view and the collision check
const DIP_BODY_H = 5.3 // DIP-20 body plus standoff
const DISC_H = 8.0 // 5 mm radial cap standing on its leads
const RA_HEADER_H = 2.6 // right-angle header lying on its side
// U5, U6, U7, J5 and J2 are drawn in JLCPCB's own frame for their LCSC parts (lib/jlcParts.tsx,
// lib/esp32s3Wroom1.tsx, lib/boxHeader.tsx), so cpl.csv needs no rotation or offset corrections.
// USBLC6-2SC6: D- takes I/O1 and D+ I/O2, the order the lanes from the module arrive in.
const Tact = TactSwitch('5.1x5.1')

/** JLCPCB basic parts, checked against its parts list. */
const LCSC = {
  R1k: 'C17513', R5k1: 'C27834', R10k: 'C17414', R47k: 'C17713',
  C100n: 'C49678', C1u: 'C28323', C10u: 'C15850', C22u: 'C45783',
  B5819W: 'C8598', LED: 'C2297', AMS1117: 'C6186', TACT: 'C318884', R1M: 'C17514',
} as const

// ---------------------------------------------------------------- the module
/**
 * ESP32-S3-WROOM-1-N16R8 (16 MB flash, 8 MB octal PSRAM: IO35-37 are taken, left open).
 * USB-C programs it through its own USB-Serial-JTAG; TX/RX test pads are the fallback.
 */
export const U5 = ESP32S3Wroom1('ESP32-S3-WROOM-1-N16R8')
  .source({ MPN: 'ESP32-S3-WROOM-1-N16R8', Manufacturer: 'Espressif', 'MPN:LCSC': 'C2913202' })
  .connect({
    GND, '3V3': V3V3, EN,
    [GPIO.BOOT]: BOOT, [GPIO.WR]: WR, [GPIO.RDY]: RDY,
    ...Object.fromEntries(GPIO.D.map((io, k) => [io, D[k]])),
    ...Object.fromEntries(GPIO.EXP.map((io, k) => [io, EXP[k]])),
    [GPIO.SDA]: SDA, [GPIO.SCL]: SCL, [GPIO.USB_DN]: USB_DN, [GPIO.USB_DP]: USB_DP,
    TXD0, RXD0,
    [GPIO.I2S_BCLK]: I2S_BCLK, [GPIO.I2S_LRCLK]: I2S_LRCLK, [GPIO.I2S_DIN]: I2S_DIN, [GPIO.AMP_SD]: AMP_SD,
    [GPIO.RADAR_RX]: RADAR_RX, [GPIO.RADAR_TX]: RADAR_TX, [GPIO.RADAR_OUT]: RADAR_OUT,
    IO8: NC, IO46: NC, IO45: NC, IO35: NC, IO36: NC, IO37: NC,
  })
/** Reset: 10 k pull-up and 1 uF on EN, Espressif's power-up delay, and the RESET button. */
export const R7 = R0805('10k').source({ MPN: '0805W8F1002T5E', 'MPN:LCSC': LCSC.R10k }).connect({ 1: EN, 2: V3V3 })
export const C8 = C0805('1u').source({ MPN: 'CL21B105KBFNNNE', 'MPN:LCSC': LCSC.C1u }).connect({ 1: EN, 2: GND })
export const SW1 = Tact('RESET').source({ MPN: 'TS-1187A-B-A-B', 'MPN:LCSC': LCSC.TACT }).connect({ A: EN, B: GND })
/** BOOT: hold IO0 low through a reset for the ROM download mode; IO0 has its own pull-up. */
export const SW2 = Tact('BOOT').source({ MPN: 'TS-1187A-B-A-B', 'MPN:LCSC': LCSC.TACT }).connect({ A: BOOT, B: GND })
/** Holds /WR high, inactive, while the module boots and its pins float. */
export const R8 = R0805('10k').source({ MPN: '0805W8F1002T5E', 'MPN:LCSC': LCSC.R10k }).connect({ 1: WR, 2: V3V3 })

// ---------------------------------------------------------------- 3.3 V and USB
/** 3.3 V for the module and sensors from V5_SYS: the jack's 5 V or USB, whichever is higher. */
export const U7 = Ams1117('AMS1117-3.3').source({ MPN: 'AMS1117-3.3', Manufacturer: 'Advanced Monolithic Systems', 'MPN:LCSC': LCSC.AMS1117 })
  .connect({ GND, VOUT: V3V3, VIN: V5_SYS })
export const C5 = C0805('10u').source({ MPN: 'CL21A106KAYNNNE', 'MPN:LCSC': LCSC.C10u }).connect({ 1: V5_SYS, 2: GND })
export const C6 = C0805('22u').source({ MPN: 'CL21A226MAQNNNE', 'MPN:LCSC': LCSC.C22u }).connect({ 1: V3V3, 2: GND })
/** At the module's 3V3 pad: 10 uF and 100 nF, Espressif's decoupling. */
export const C9 = C0805('10u').source({ MPN: 'CL21A106KAYNNNE', 'MPN:LCSC': LCSC.C10u }).connect({ 1: V3V3, 2: GND })
export const C7 = C0805('100n').source({ MPN: 'CC0805KRX7R9BB104', 'MPN:LCSC': LCSC.C100n }).connect({ 1: V3V3, 2: GND })
/** The jack's 5 V into V5_SYS; keeps USB from back-feeding the VFD. */
export const D2 = SOD123('B5819W').source({ MPN: 'B5819W', 'MPN:LCSC': LCSC.B5819W }).connect({ A: V5, K: V5_SYS })
/** USB's 5 V into V5_SYS; keeps the jack from back-feeding the USB host. */
export const D3 = SOD123('B5819W').source({ MPN: 'B5819W', 'MPN:LCSC': LCSC.B5819W }).connect({ A: VBUS, K: V5_SYS })
/** USB-C, a USB 2.0 device: 5.1 k on each CC asks the host or charger for 5 V. */
export const J5 = UsbC16('TYPE-C-31-M-12').source({ MPN: 'TYPE-C-31-M-12', Manufacturer: 'Korean Hroparts', 'MPN:LCSC': 'C165948' })
  .connect({ GND, VBUS, CC1, CC2, DP: USB_DP, DN: USB_DN, SBU1: NC, SBU2: NC, SHIELD: GND })
export const R5 = R0805('5.1k').source({ MPN: '0805W8F5101T5E', 'MPN:LCSC': LCSC.R5k1 }).connect({ 1: CC1, 2: GND })
export const R6 = R0805('5.1k').source({ MPN: '0805W8F5101T5E', 'MPN:LCSC': LCSC.R5k1 }).connect({ 1: CC2, 2: GND })
/** ESD clamp on D+, D- and VBUS, at the connector. */
export const U6 = Usblc6('USBLC6-2SC6').source({ MPN: 'USBLC6-2SC6', Manufacturer: 'STMicroelectronics', 'MPN:LCSC': 'C7519' })
  .connect({ IO1: USB_DN, IO2: USB_DP, GND, VBUS })

// ---------------------------------------------------------------- power for the VFD
/** 5.5/2.1 mm DC jack (SparkFun PRT-10811), centre positive; pin 3 is the sleeve switch, tied to GND. Owned; opening on the right edge. */
export const J1 = BarrelJack10811('DC jack 5.5/2.1').source({ MPN: '10811', Manufacturer: 'SparkFun', Description: 'DC barrel jack 5.5x2.1 mm, right angle THT (4UCON 18742), owned' }).connect({ 1: V5, 2: GND, 3: GND })
/** Bulk 1000 uF at the VFD connector: the VFD's switch-on surge. Owned, THT radial D10 P5, 17.5 mm tall. */
export const C1 = CapRadial('1000u 16V', { height: C1_HEIGHT }).source({ MPN: '16YXJ1000MT810X16', Manufacturer: 'Rubycon', Description: 'Al electrolytic 1000 uF 16 V radial D10 x 16 P5.0, owned' }).connect({ 1: V5, 2: GND })
export const C2 = C0805('10u').source({ MPN: 'CL21A106KAYNNNE', 'MPN:LCSC': LCSC.C10u }).connect({ 1: V5, 2: GND })
export const R1 = R0805('1k').source({ MPN: '0805W8F1001T5E', 'MPN:LCSC': LCSC.R1k }).connect({ 1: V5, 2: LED_A })
export const D1 = LED0805('green').source({ MPN: 'KT-0805G', 'MPN:LCSC': LCSC.LED }).connect({ A: LED_A, K: GND })

// ---------------------------------------------------------------- level shifters, owned DIPs
// U1 carries D0..D7: channel n carries bit 8-n (A1/B1 = D7 ... A8/B8 = D0). The bus leaves the module
// with D7 innermost, so it reaches U1's A column top-down D7..D0 and J2 the same way, with no crossing.
export const U1 = DIP20_245('SN74AHCT245N', { height: DIP_BODY_H }).source({ MPN: 'SN74AHCT245N', Manufacturer: 'Texas Instruments' }).connect({
  DIR: V5, OE: GND, VCC: V5, GND,
  A1: D[7], A2: D[6], A3: D[5], A4: D[4], A5: D[3], A6: D[2], A7: D[1], A8: D[0],
  B1: VFD_D[7], B2: VFD_D[6], B3: VFD_D[5], B4: VFD_D[4], B5: VFD_D[3], B6: VFD_D[2], B7: VFD_D[1], B8: VFD_D[0],
})
/** /WR buffer: A1 = WR, B1 = VFD_WR; unused inputs to GND, unused outputs open. */
export const U2 = DIP20_245('SN74AHCT245N', { height: DIP_BODY_H }).source({ MPN: 'SN74AHCT245N', Manufacturer: 'Texas Instruments' }).connect({
  DIR: V5, OE: GND, VCC: V5, GND,
  A1: WR, A2: GND, A3: GND, A4: GND, A5: GND, A6: GND, A7: GND, A8: GND,
  B1: VFD_WR, B2: NC, B3: NC, B4: NC, B5: NC, B6: NC, B7: NC, B8: NC,
})
export const C3 = CapDisc('100n', { height: DISC_H }).source({ MPN: 'K104K15X7RF5TL2', Manufacturer: 'Vishay', Description: '100 nF 50 V X7R radial P5.0, owned' }).connect({ 1: V5, 2: GND })
export const C4 = CapDisc('100n', { height: DISC_H }).source({ MPN: 'K104K15X7RF5TL2', Manufacturer: 'Vishay', Description: '100 nF 50 V X7R radial P5.0, owned' }).connect({ 1: V5, 2: GND })

// ---------------------------------------------------------------- RDY readback
// VFD RDY is open collector with 47 k to 5 V inside the module. 10 k to 3V3 and 47 k to GND
// hold the node at about 3.06 V high (3.0 to 3.13 V worst case: above V_IH 2.475 V, below 3V3)
// and 0.2 V low.
export const R_RDY1 = R0805('10k').source({ MPN: '0805W8F1002T5E', 'MPN:LCSC': LCSC.R10k }).connect({ 1: RDY, 2: V3V3 })
export const R_RDY2 = R0805('47k').source({ MPN: '0805W8F4702T5E', 'MPN:LCSC': LCSC.R47k }).connect({ 1: RDY, 2: GND })

// ---------------------------------------------------------------- connectors
/** To VFD CN4 by a straight 16-way IDC ribbon (female-female), pin 1 to pin 1. */
export const J2 = BoxHeader2x08('VFD CN4 2x8 box').source({ MPN: 'BH254VS-16P', Manufacturer: 'XFCN', 'MPN:LCSC': 'C19190396', Description: 'male shrouded IDC box header 2x8 2.54 mm SMD vertical, keyed' })
  .connect(Object.fromEntries(CN4.map((n, i) => [i + 1, NET[n]])))

// J8 lies on the left edge, pad 1 (square) at its bottom end. Top to bottom it reads 3V3, GND, then
// IO4, IO5, IO6, IO7, IO15, IO16, the order of the module's left-side pads, so the routes never cross.
/** Expansion: pad 8 .. pad 1 = 3V3, GND, IO4, IO5, IO6, IO7, IO15, IO16. */
export const J8 = HeaderRA8('EXP 1x8 RA', { height: RA_HEADER_H }).source({ MPN: '1x8P 2.54 male header right-angle' })
  .connect({ 8: V3V3, 7: GND, 6: EXP[0], 5: EXP[1], 4: EXP[2], 3: EXP[3], 2: EXP[4], 1: EXP[5] })

// ---------------------------------------------------------------- air sensors, owned Adafruit breakouts
// Soldered on by their own 1x5 headers: VIN, 3V, GND, SCL, SDA. VIN takes 3V3, not 5 V: the SGP40's
// 10k I2C pull-ups go to VIN, and the ESP32's pins are 3.3 V only. Their pull-ups are the bus pull-ups.
const breakout = (ref: string, value: string, MPN: string) =>
  BreakoutRow(value, { ref }).source({ MPN, Manufacturer: 'Adafruit', Description: `${value} STEMMA QT breakout, owned, soldered by its header` })
    .connect({ 1: V3V3, 2: NC, 3: GND, 4: SCL, 5: SDA })
/** Adafruit 4829, SGP40 VOC sensor. */
export const U3 = breakout('U3', 'SGP40', '4829')
/** Adafruit 5190, SCD-41 CO2, temperature and humidity sensor. */
export const U4 = breakout('U4', 'SCD-41', '5190')

// ---------------------------------------------------------------- test pads
/** V5 at the display connector: the acceptance check is >= 4.9 V here with the VFD running. */
export const TP1 = TestPad()('V5').connect({ 1: V5 })
export const TP2 = TestPad()('GND').connect({ 1: GND })
export const TP3 = TestPad()('RDY').connect({ 1: RDY })
export const TP4 = TestPad()('/WR').connect({ 1: VFD_WR })
export const TP5 = TestPad()('3V3').connect({ 1: V3V3 })
/** UART0, the fallback way in: a 3.3 V USB-serial adapter and the BOOT button can always flash it. */
export const TP6 = TestPad()('TX').connect({ 1: TXD0 })
export const TP7 = TestPad()('RX').connect({ 1: RXD0 })

// ---------------------------------------------------------------- ambient light, for dimming the VFD
/** LTR-303ALS-01 on the sensors' I2C bus (0x29), under the clear back panel; INT left open, it is polled. */
export const U8 = Ltr303('LTR-303ALS-01').source({ MPN: 'LTR-303ALS-01', Manufacturer: 'Lite-On', 'MPN:LCSC': 'C364577' })
  .connect({ VDD: V3V3, GND, SCL, SDA, INT: NC, NC })
export const C10 = C0805('1u').source({ MPN: 'CL21B105KBFNNNE', 'MPN:LCSC': LCSC.C1u }).connect({ 1: V3V3, 2: GND })

// ---------------------------------------------------------------- alarm speaker
/**
 * MAX98357A I2S class-D amp from V5 into the FS-1340 (8 ohm, 1 W). GAIN_SLOT open: 9 dB. SD_MODE through
 * R9 (1 M) against its internal 100 k: the GPIO low shuts the amp down, high plays (L+R)/2. Into 8 ohm at
 * 5 V it can give about 1.4 W, over the speaker's 1 W: firmware keeps the volume below about 70 %.
 */
export const U9 = Max98357('MAX98357AETE+T').source({ MPN: 'MAX98357AETE+T', Manufacturer: 'Analog Devices', 'MPN:LCSC': 'C910544' })
  .connect({ DIN: I2S_DIN, GAIN_SLOT: NC, GND, SD_MODE: AMP_SDM, NC, VDD: V5, OUTP: SPK_P, OUTN: SPK_N, LRCLK: I2S_LRCLK, BCLK: I2S_BCLK })
export const R9 = R0805('1M').source({ MPN: '0805W8F1004T5E', 'MPN:LCSC': LCSC.R1M }).connect({ 1: AMP_SD, 2: AMP_SDM })
export const C11 = C0805('10u').source({ MPN: 'CL21A106KAYNNNE', 'MPN:LCSC': LCSC.C10u }).connect({ 1: V5, 2: GND })
export const C12 = C0805('100n').source({ MPN: 'CC0805KRX7R9BB104', 'MPN:LCSC': LCSC.C100n }).connect({ 1: V5, 2: GND })
/** FS-1340 micro speaker, 13 x 13 x 4 mm, on top: the alarm. */
export const LS1 = Fs1340('FS-1340').source({ MPN: 'FS-1340', 'MPN:LCSC': 'C482342' }).connect({ P: SPK_P, N: SPK_N, MNT: NC })

// ---------------------------------------------------------------- presence radar header
/**
 * HLK-LD2410C 24 GHz presence radar, off board in the case facing the room (the VFD would block it here),
 * on jumper wires. J9 pins are named as the radar's: 5V, G, TX, RX, OUT; wire like to like.
 */
const HeaderV5 = kicadFootprint('Connector_PinHeader_2.54mm:PinHeader_1x05_P2.54mm_Vertical', { prefix: 'J', silk: 'none' })
export const J9 = HeaderV5('RADAR 1x5').source({ MPN: '1x5P 2.54 male header vertical' })
  .connect({ 1: V5, 2: GND, 3: RADAR_TX, 4: RADAR_RX, 5: RADAR_OUT })
