// Craft catalog shared by the simulation, renderers and settings panel.
// Dimensions are metres, mass kilograms, power kilowatts and speeds m/s
// unless a field name says otherwise. Handling coefficients are calibrated
// against the legacy rescue boat / helicopter so their default behaviour is
// unchanged, while the additional craft use their own mass, rotor, power and
// hydrodynamic characteristics.

export type BoatModelId = 'rescue' | 'rbs3'
export type HelicopterModelId = 'rescue' | 'mh60r' | 'apache' | 'k52'

export interface CasingSpec {
  /** Ejection port in the craft's local frame. */
  port: [number, number, number]
  /** Initial casing velocity relative to the craft, in metres per second. */
  velocity: [number, number, number]
  /** Enlarged visual dimensions, in metres. */
  length: number
  radius: number
}

export interface GunSpec {
  name: string
  caliber: string
  /** Cyclic rate in rounds per minute. */
  rpm: number
  /** Muzzle velocity in metres per second. */
  speed: number
  /** Maximum tracer travel in metres before it burns out. */
  range: number
  /** Cone half-angle in radians. */
  spread: number
  /** Muzzle in the craft's local frame (bow is -Z). */
  muzzle: [number, number, number]
  /** Barrel direction in the craft's local frame. */
  direction: [number, number, number]
  /** Tracer streak thickness in metres. */
  width: number
  /** Muzzle-flash visual radius in metres. */
  flash: number
  /** 0 = light machine-gun crack, 1 = heavy automatic-cannon thump. */
  tone: number
  /** Calibre family carried on its tracers for armoured-target resolution. */
  roundClass?: 'rifle' | 'heavy-mg' | 'autocannon'
  /** Rounds in the ready magazine or belt before the gun runs dry. Absent means an endless feed. */
  magazine?: number
  /** Reload pause in seconds after the magazine empties; required when `magazine` is set. */
  reload?: number
  /** Visible spent cartridge and ejection-port behaviour. */
  casing: CasingSpec
  /** Quadratic air drag constant in 1/m (deceleration = drag * v²). Absent means no drag. */
  drag?: number
  /** Rounds leave with the carrier's own velocity added to the muzzle velocity. */
  inherit?: boolean
}

export interface BoatLights {
  stern: [number, number, number]
  deckL: [number, number, number]
  deckR: [number, number, number]
  cabin: [number, number, number]
  search: [number, number, number]
}

export interface BoatSpec {
  id: BoatModelId
  name: string
  role: string
  uiDetail: string
  length: number
  beam: number
  draft: number
  mass: number
  engines: string
  powerKW: number
  propellers: number
  /** Published/design maximum speed in m/s (1 kn = 0.514444 m/s). */
  maxSpeed: number
  cruiseSpeed: number
  armament: string[]
  /** Primary crew-served machine gun; absent on unarmed craft. */
  gun?: GunSpec
  /** Searchlight boresight in hull coordinates (bow is -Z). */
  forward: [number, number, number]
  /** Upper/lower speed clamp used when handing control back from the helicopter. */
  relocateMax: number
  /** Hull probes: [z, halfBeam, weight] from transom to stem. */
  probes: [number, number, number][]
  // Longitudinal handling in legacy pace units (world speed = pace * speedScale).
  thrustForward: number
  thrustReverse: number
  dragLinear: number
  dragReverse: number
  dragConstant: number
  rudderDrag: number
  rudderRate: number
  yawGain: number
  steerSpan: number
  steerMin: number
  steerMax: number
  reverseTurnPace: number
  driftYaw: number
  driftRoll: number
  pitchDrag: number
  throttleRise: number
  throttleFall: number
  autoCruise: number
  initialPace: number
  reverseClamp: number
  planingStart: number
  planingFull: number
  draftOffset: number
  planingLift: number
  planingPitch: number
  pitchGain: number
  rollGain: number
  turnLean: number
  pitchDown: number
  pitchDownSteep: number
  pitchUp: number
  pitchUpSteep: number
  rollBase: number
  rollSteep: number
  heaveStiffness: number
  heaveDamping: number
  heaveRiseGain: number
  heaveMaxAccel: number
  heaveDownAccel: number
  heaveMinVel: number
  heaveMaxVel: number
  separation: number
  maxSink: number
  pitchStiffness: number
  pitchDamping: number
  rollStiffness: number
  rollDamping: number
  lights: BoatLights
}

const rescueLights: BoatLights = {
  stern: [0, 0.93, 6.34],
  deckL: [-1.36, 2.62, 4.54],
  deckR: [1.36, 2.62, 4.54],
  cabin: [0, 3.04, -0.71],
  search: [0, 4.501, -2.405],
}

export const boatSpecs: Record<BoatModelId, BoatSpec> = {
  rescue: {
    id: 'rescue',
    name: 'Rescue 45',
    role: 'Perahu penyelamat',
    uiDetail: 'Perahu penyelamat 13 m · lambung dalam-V · 2 mesin · 41 kn',
    length: 13.02,
    beam: 4.36,
    draft: 1.42,
    mass: 9800,
    engines: '2 × diesel inboard',
    powerKW: 670,
    propellers: 2,
    maxSpeed: 21.35,
    cruiseSpeed: 14.9,
    armament: [],
    forward: [0, -0.227, -1],
    relocateMax: 12.2,
    probes: [
      [5.55, 1.7, 0.94],
      [3.42, 1.86, 1.06],
      [1.18, 1.9, 1.1],
      [-1.18, 1.8, 1.1],
      [-3.42, 1.52, 1.06],
      [-5.55, 0.78, 0.94],
    ],
    thrustForward: 6.9,
    thrustReverse: 3.7,
    dragLinear: 0.034,
    dragReverse: 0.108,
    dragConstant: 0.132,
    rudderDrag: 0.069,
    rudderRate: 4.8,
    yawGain: 0.48,
    steerSpan: 7,
    steerMin: 0.155,
    steerMax: 1.15,
    reverseTurnPace: -0.28,
    driftYaw: 0.24,
    driftRoll: 1.72,
    pitchDrag: 0.64,
    throttleRise: 2.4,
    throttleFall: 3.8,
    autoCruise: 0.54,
    initialPace: 8.6,
    reverseClamp: 9,
    planingStart: 3,
    planingFull: 12,
    draftOffset: 0.153,
    planingLift: 0.082,
    planingPitch: 0.058,
    pitchGain: 0.94,
    rollGain: 0.76,
    turnLean: 0.037,
    pitchDown: 0.52,
    pitchDownSteep: 0.49,
    pitchUp: 0.55,
    pitchUpSteep: 0.5,
    rollBase: 0.72,
    rollSteep: 0.24,
    heaveStiffness: 88,
    heaveDamping: 12.7,
    heaveRiseGain: 0.69,
    heaveMaxAccel: 38,
    heaveDownAccel: 13,
    heaveMinVel: -10.5,
    heaveMaxVel: 8.5,
    separation: 0.54,
    maxSink: 0.67,
    pitchStiffness: 77,
    pitchDamping: 11.45,
    rollStiffness: 34,
    rollDamping: 6.1,
    lights: rescueLights,
  },
  rbs3: {
    id: 'rbs3',
    name: 'RB-S III',
    role: 'Response Boat–Small III',
    uiDetail:
      'Aluminium 9,7 m · 2 × 300 hp outboard · 45 kn · RWS .50 aktif + 2 × M240',
    length: 9.65,
    beam: 2.59,
    draft: 0.99,
    mass: 3400,
    engines: '2 × 300 hp gasoline outboard',
    powerKW: 447,
    propellers: 2,
    maxSpeed: 23.15,
    cruiseSpeed: 15.43,
    armament: ['1 × .50 cal M2HB remote weapon station', '2 × 7.62 mm M240B pintle mounts'],
    gun: {
      name: 'M2HB .50 cal RWS',
      caliber: '.50 BMG',
      rpm: 550,
      speed: 890,
      range: 1000,
      spread: 0.0055,
      muzzle: [0.08, 1.98, -4.34],
      direction: [0, -0.06, -1],
      width: 0.085,
      flash: 0.72,
      tone: 0.28,
      roundClass: 'heavy-mg',
      casing: {
        port: [0.31, 1.99, -2.78],
        velocity: [4.2, 2.6, 1.4],
        length: 0.18,
        radius: 0.035,
      },
    },
    forward: [0, -0.245, -1],
    relocateMax: 13.35,
    probes: [
      [4.25, 1.2, 0.92],
      [2.65, 1.27, 1.05],
      [0.92, 1.295, 1.1],
      [-0.92, 1.24, 1.1],
      [-2.62, 1.03, 1.05],
      [-4.22, 0.6, 0.94],
    ],
    thrustForward: 9.34,
    thrustReverse: 5.67,
    dragLinear: 0.039,
    dragReverse: 0.115,
    dragConstant: 0.175,
    rudderDrag: 0.075,
    rudderRate: 5.6,
    yawGain: 0.62,
    steerSpan: 5.8,
    steerMin: 0.18,
    steerMax: 1.25,
    reverseTurnPace: -0.3,
    driftYaw: 0.26,
    driftRoll: 1.6,
    pitchDrag: 0.64,
    throttleRise: 3.1,
    throttleFall: 4.4,
    autoCruise: 0.52,
    initialPace: 9.2,
    reverseClamp: 11.2,
    planingStart: 2,
    planingFull: 10,
    draftOffset: 0.115,
    planingLift: 0.085,
    planingPitch: 0.05,
    pitchGain: 0.9,
    rollGain: 0.78,
    turnLean: 0.032,
    pitchDown: 0.56,
    pitchDownSteep: 0.52,
    pitchUp: 0.6,
    pitchUpSteep: 0.52,
    rollBase: 0.8,
    rollSteep: 0.27,
    heaveStiffness: 108,
    heaveDamping: 12.2,
    heaveRiseGain: 0.72,
    heaveMaxAccel: 46,
    heaveDownAccel: 15,
    heaveMinVel: -11.5,
    heaveMaxVel: 9.5,
    separation: 0.58,
    maxSink: 0.62,
    pitchStiffness: 96,
    pitchDamping: 11.8,
    rollStiffness: 48,
    rollDamping: 6.8,
    lights: {
      stern: [0, 0.82, 4.62],
      deckL: [-0.92, 2.57, 0.3],
      deckR: [0.92, 2.57, 0.3],
      cabin: [0, 1.92, -0.62],
      search: [0, 2.82, -1.58],
    },
  },
}

export interface HelicopterLights {
  deckL: [number, number, number]
  deckR: [number, number, number]
  cabin: [number, number, number]
  search: [number, number, number]
  /** Searchlight / sensor boresight direction in hull coordinates. */
  forward: [number, number, number]
}

export interface HelicopterSpec {
  id: HelicopterModelId
  name: string
  role: string
  uiDetail: string
  length: number
  rotorRadius: number
  rotorBlades: number
  rotorChord: number
  rotorRpm: number
  coaxial: boolean
  tailRotorRadius: number
  tailBlades: number
  rotorHubZ: number
  mass: number
  maxTakeoff: number
  engineCount: number
  engineName: string
  enginePowerKW: number
  maxSpeed: number
  serviceCeiling: number
  armament: string[]
  /** Primary crew-served gun; absent on rescue helicopters. */
  gun?: GunSpec
  /** Simulation fight envelope. ceiling is the playable cap of the sea scene. */
  cruise: number
  reverse: number
  climb: number
  sink: number
  clearance: number
  ceiling: number
  hoistReach: number
  hoistRate: number
  winch: { x: number; y: number; z: number }
  // Handling and rotor/aerodynamic response.
  accelRate: number
  decelRate: number
  coastRate: number
  climbRiseRate: number
  climbSettleRate: number
  yawSlow: number
  yawFastReduction: number
  fastPoint: number
  pitchGain: number
  pitchAccel: number
  pitchMin: number
  pitchMax: number
  rollGain: number
  rollLimit: number
  driftFactor: number
  washSpeed: number
  washNear: number
  washFar: number
  rotorOmega: number
  tailOmega: number
  rotorInertia: number
  /** Render/model frame anchors. */
  hub: { x: number; y: number; z: number }
  upperHub?: { x: number; y: number; z: number }
  tailHub: { x: number; y: number; z: number }
  lights: HelicopterLights
}

/** Legacy rescue helicopter constants, kept as the default model. */
export const flight = {
  cruise: 38,
  reverse: 9,
  climb: 7.5,
  sink: 6,
  clearance: 2.6,
  ceiling: 240,
  hoistReach: 34,
  hoistRate: 4.5,
  winch: { x: 1.72, y: 2.55, z: -0.35 },
} as const

export const helicopterSpecs: Record<HelicopterModelId, HelicopterSpec> = {
  rescue: {
    id: 'rescue',
    name: 'Rescue',
    role: 'Helikopter penyelamat',
    uiDetail: 'Helikopter SAR · rotor 11,6 m / 4 bilah · derek penyelamat · 74 kn',
    length: 13.0,
    rotorRadius: 5.8,
    rotorBlades: 4,
    rotorChord: 0.36,
    rotorRpm: 325,
    coaxial: false,
    tailRotorRadius: 1.05,
    tailBlades: 4,
    rotorHubZ: -0.35,
    mass: 6500,
    maxTakeoff: 8500,
    engineCount: 2,
    engineName: '2 × turboshaft 1.000 kW',
    enginePowerKW: 1000,
    maxSpeed: 40,
    serviceCeiling: 4500,
    armament: [],
    cruise: flight.cruise,
    reverse: flight.reverse,
    climb: flight.climb,
    sink: flight.sink,
    clearance: flight.clearance,
    ceiling: flight.ceiling,
    hoistReach: flight.hoistReach,
    hoistRate: flight.hoistRate,
    winch: { ...flight.winch },
    accelRate: 0.5,
    decelRate: 0.9,
    coastRate: 0.62,
    climbRiseRate: 1.9,
    climbSettleRate: 3.2,
    yawSlow: 0.78,
    yawFastReduction: 0.34,
    fastPoint: 34,
    pitchGain: 0.24,
    pitchAccel: 0.011,
    pitchMin: -0.42,
    pitchMax: 0.3,
    rollGain: 0.034,
    rollLimit: 0.5,
    driftFactor: 1,
    washSpeed: 8.5,
    washNear: 7,
    washFar: 48,
    rotorOmega: 34,
    tailOmega: 190,
    rotorInertia: 0.5,
    hub: { x: 0, y: 4.05, z: -0.35 },
    tailHub: { x: -0.3, y: 3.55, z: 8.55 },
    lights: {
      deckL: [-0.72, 0.8, -2.3],
      deckR: [0.72, 0.8, -2.3],
      cabin: [0, 2.1, -0.2],
      search: [0.62, 0.98, -3.4],
      forward: [0, -0.62, -1],
    },
  },
  mh60r: {
    id: 'mh60r',
    name: 'MH-60R/CG',
    role: 'Sikorsky MH-60R Seahawk / Coast Guard',
    uiDetail:
      'Sikorsky MH-60R/CG · 2 × T700 1.410 kW · rotor 16,3 m / 4 bilah · 140 kn · Hellfire, Mk54, M240 aktif',
    length: 19.76,
    rotorRadius: 8.175,
    rotorBlades: 4,
    rotorChord: 0.53,
    rotorRpm: 258,
    coaxial: false,
    tailRotorRadius: 1.675,
    tailBlades: 4,
    rotorHubZ: -0.2,
    mass: 9657,
    maxTakeoff: 10682,
    engineCount: 2,
    engineName: '2 × GE T700-GE-401C 1.410 kW',
    enginePowerKW: 1410,
    maxSpeed: 72.0,
    serviceCeiling: 5800,
    armament: [
      'AGM-114 Hellfire (pylon quad launcher)',
      'Mk 54 torpedo',
      'APKWS / 7.62 mm M240',
    ],
    gun: {
      name: 'M240B 7,62 mm pintu kabin',
      caliber: '7.62 × 51 mm NATO',
      rpm: 600,
      speed: 853,
      range: 800,
      spread: 0.011,
      muzzle: [1.3, 1.98, -1.06],
      direction: [0.012, -0.075, -1],
      width: 0.09,
      flash: 0.58,
      tone: 0.12,
      roundClass: 'rifle',
      casing: {
        port: [1.49, 1.99, -0.02],
        velocity: [3.8, 2.5, 1.2],
        length: 0.13,
        radius: 0.027,
      },
    },
    cruise: 69,
    reverse: 13,
    climb: 8.4,
    sink: 6.5,
    clearance: 3.1,
    ceiling: 420,
    hoistReach: 36,
    hoistRate: 4.2,
    winch: { x: 1.86, y: 2.62, z: 0.15 },
    accelRate: 0.34,
    decelRate: 0.62,
    coastRate: 0.44,
    climbRiseRate: 1.65,
    climbSettleRate: 2.9,
    yawSlow: 0.66,
    yawFastReduction: 0.3,
    fastPoint: 64,
    pitchGain: 0.22,
    pitchAccel: 0.009,
    pitchMin: -0.36,
    pitchMax: 0.26,
    rollGain: 0.028,
    rollLimit: 0.44,
    driftFactor: 1.05,
    washSpeed: 10.4,
    washNear: 8,
    washFar: 56,
    rotorOmega: (258 / 60) * Math.PI * 2,
    tailOmega: 165,
    rotorInertia: 0.4,
    hub: { x: 0, y: 3.85, z: -0.2 },
    tailHub: { x: -0.42, y: 4.0, z: 9.45 },
    lights: {
      deckL: [-1.0, 0.92, -2.6],
      deckR: [1.0, 0.92, -2.6],
      cabin: [0, 2.2, -0.6],
      search: [0.68, 1.0, -4.3],
      forward: [0, -0.55, -1],
    },
  },
  apache: {
    id: 'apache',
    name: 'Apache',
    role: 'Boeing AH-64 Apache',
    uiDetail:
      'AH-64E Apache · 2 × T700 1.487 kW · rotor 14,6 m / 4 bilah · 150+ kn · M230 30 mm aktif, 16 Hellfire, roket',
    length: 17.73,
    rotorRadius: 7.3,
    rotorBlades: 4,
    rotorChord: 0.53,
    rotorRpm: 289,
    coaxial: false,
    tailRotorRadius: 1.4,
    tailBlades: 4,
    rotorHubZ: 0.35,
    mass: 6838,
    maxTakeoff: 10433,
    engineCount: 2,
    engineName: '2 × GE T700-GE-701D 1.487 kW',
    enginePowerKW: 1487,
    maxSpeed: 77.0,
    serviceCeiling: 6096,
    armament: [
      '1 × 30 mm M230 chain gun (1.200 rds)',
      '16 × AGM-114 Hellfire',
      '76 × 70 mm Hydra 70 rockets',
    ],
    gun: {
      name: 'M230 30 mm chain gun',
      caliber: '30 × 113 mm',
      rpm: 625,
      speed: 805,
      range: 1300,
      spread: 0.0075,
      muzzle: [0, 0.88, -4.2],
      direction: [0, -0.08, -1],
      width: 0.13,
      flash: 1.35,
      tone: 0.78,
      roundClass: 'autocannon',
      casing: {
        port: [0.24, 0.98, -2.85],
        velocity: [4.6, 1.6, 1.8],
        length: 0.23,
        radius: 0.047,
      },
    },
    cruise: 73,
    reverse: 12,
    climb: 14.2,
    sink: 8,
    clearance: 2.5,
    ceiling: 380,
    hoistReach: 30,
    hoistRate: 5,
    winch: { x: 1.05, y: 2.05, z: 0.55 },
    accelRate: 0.46,
    decelRate: 0.82,
    coastRate: 0.55,
    climbRiseRate: 2.5,
    climbSettleRate: 4.1,
    yawSlow: 1.02,
    yawFastReduction: 0.42,
    fastPoint: 64,
    pitchGain: 0.27,
    pitchAccel: 0.014,
    pitchMin: -0.4,
    pitchMax: 0.28,
    rollGain: 0.038,
    rollLimit: 0.58,
    driftFactor: 0.84,
    washSpeed: 8.2,
    washNear: 6,
    washFar: 46,
    rotorOmega: (289 / 60) * Math.PI * 2,
    tailOmega: 205,
    rotorInertia: 0.62,
    hub: { x: 0, y: 3.2, z: 0.35 },
    tailHub: { x: -0.46, y: 3.25, z: 8.25 },
    lights: {
      deckL: [-0.9, 0.65, -1.8],
      deckR: [0.9, 0.65, -1.8],
      cabin: [0, 1.7, -1.8],
      search: [0.44, 0.95, -4.2],
      forward: [0, -0.6, -1],
    },
  },
  k52: {
    id: 'k52',
    name: 'Ka-52',
    role: 'Kamov Ka-52 Alligator',
    uiDetail:
      'Ka-52 Alligator · rotor koaksial 2 × 3 bilah 14,5 m · 2 × TV3-117 1.790 kW · 310 km/j · 2A42 30 mm aktif, 12 Vikhr, roket',
    length: 16.0,
    rotorRadius: 7.25,
    rotorBlades: 3,
    rotorChord: 0.55,
    rotorRpm: 280,
    coaxial: true,
    tailRotorRadius: 0,
    tailBlades: 0,
    rotorHubZ: -0.25,
    mass: 7800,
    maxTakeoff: 10800,
    engineCount: 2,
    engineName: '2 × Klimov TV3-117VMA 1.790 kW',
    enginePowerKW: 1790,
    maxSpeed: 86.1,
    serviceCeiling: 5500,
    armament: [
      '1 × 30 mm 2A42 cannon',
      '12 × 9K121 Vikhr ATGM',
      '40 × 80 mm S-8 rockets (2 pods)',
    ],
    gun: {
      name: '2A42 30 mm cannon',
      caliber: '30 × 165 mm',
      rpm: 550,
      speed: 970,
      range: 1500,
      spread: 0.0065,
      muzzle: [0.86, 1.52, -3.37],
      direction: [0, -0.08, -1],
      width: 0.14,
      flash: 1.5,
      tone: 0.9,
      roundClass: 'autocannon',
      casing: {
        port: [1.06, 1.54, -2.15],
        velocity: [4.4, 1.9, 1.6],
        length: 0.25,
        radius: 0.05,
      },
    },
    cruise: 78,
    reverse: 13,
    climb: 12.5,
    sink: 7,
    clearance: 2.7,
    ceiling: 400,
    hoistReach: 32,
    hoistRate: 4.8,
    winch: { x: 1.15, y: 2.2, z: 0.65 },
    accelRate: 0.42,
    decelRate: 0.76,
    coastRate: 0.52,
    climbRiseRate: 2.25,
    climbSettleRate: 3.7,
    yawSlow: 0.96,
    yawFastReduction: 0.38,
    fastPoint: 68,
    pitchGain: 0.25,
    pitchAccel: 0.012,
    pitchMin: -0.38,
    pitchMax: 0.28,
    rollGain: 0.036,
    rollLimit: 0.54,
    driftFactor: 0.9,
    washSpeed: 9.2,
    washNear: 6.5,
    washFar: 50,
    rotorOmega: (280 / 60) * Math.PI * 2,
    tailOmega: 0,
    rotorInertia: 0.56,
    hub: { x: 0, y: 3.65, z: -0.25 },
    upperHub: { x: 0, y: 4.25, z: -0.25 },
    tailHub: { x: 0, y: 4.25, z: 8.35 },
    lights: {
      deckL: [-0.95, 0.78, -2.0],
      deckR: [0.95, 0.78, -2.0],
      cabin: [0, 1.85, -2.0],
      search: [0.4, 1.0, -4.05],
      forward: [0, -0.58, -1],
    },
  },
}

export const AIR_DENSITY = 1.225
export const GRAVITY = 9.81
export const KNOTS_TO_MS = 0.514444
export const MS_TO_KNOTS = 1 / KNOTS_TO_MS

export interface HelicopterMetrics {
  discArea: number
  discLoading: number
  rotorTipSpeed: number
  hoverInducedVelocity: number
  idealHoverPowerKW: number
  hoverPowerKW: number
  powerLoading: number
}

// Momentum theory estimates at maximum takeoff mass, using a figure of merit
// of 0.72 for the rotor system. Exposed for tests, tuning and model cards.
export function helicopterMetrics(spec: HelicopterSpec, figureOfMerit = 0.72): HelicopterMetrics {
  const areaPerRotor = Math.PI * spec.rotorRadius * spec.rotorRadius
  const totalArea = areaPerRotor * (spec.coaxial ? 2 : 1)
  const weight = spec.maxTakeoff * GRAVITY
  const tipSpeed = (spec.rotorRpm / 60) * Math.PI * 2 * spec.rotorRadius
  const induced = Math.sqrt(weight / (2 * AIR_DENSITY * totalArea))
  const idealPower = (weight * induced) / 1000
  return {
    discArea: totalArea,
    discLoading: weight / totalArea,
    rotorTipSpeed: tipSpeed,
    hoverInducedVelocity: induced,
    idealHoverPowerKW: idealPower,
    hoverPowerKW: idealPower / figureOfMerit,
    powerLoading: (spec.engineCount * spec.enginePowerKW) / (spec.maxTakeoff / 1000),
  }
}

export function isBoatModel(value: unknown): value is BoatModelId {
  return value === 'rescue' || value === 'rbs3'
}

export function isHelicopterModel(value: unknown): value is HelicopterModelId {
  return value === 'rescue' || value === 'mh60r' || value === 'apache' || value === 'k52'
}

/** Armed variants carry the primary gun and automatic anti-submarine torpedoes; rescue craft stay unarmed. */
export function isArmedCraft(spec: BoatSpec | HelicopterSpec): boolean {
  return Boolean(spec.gun) && spec.armament.length > 0
}
