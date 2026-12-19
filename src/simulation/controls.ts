import { touchControls } from './touch.ts'
import { clamp } from './math.ts'
import type { Chase } from './camera.ts'
import type { CraftKind } from './craft.ts'
import type { Helm } from './vessel.ts'
import type { StormAudio } from '../atmosphere/audio.ts'
import type { Lightning } from '../atmosphere/lightning.ts'
import {
  boatSpecs,
  helicopterSpecs,
  isBoatModel,
  isHelicopterModel,
  type BoatModelId,
  type HelicopterModelId,
} from './models.ts'
import {
  isWeatherMode,
  weatherSpecs,
  type WeatherKind,
  type WeatherMode,
} from './weather.ts'

let messageTimer = 0
export function notify(text: string, duration = 1800) {
  const notice = document.getElementById('notice')!
  clearTimeout(messageTimer)
  notice.innerText = text
  notice.classList.toggle('visible', Boolean(text))
  if (duration) messageTimer = window.setTimeout(() => notice.classList.remove('visible'), duration)
}

const encountersKey = 'storm-passage.encounters'
const autoFireKey = 'storm-passage.autofire'
const craftKey = 'storm-passage.craft'
const weatherKey = 'storm-passage.weather'
const boatKey = 'storm-passage.boat'
const heliKey = 'storm-passage.heli'

// Automatic fire at threatening sharks, pterosaurs and Spinosaurus is on unless switched off.
export function initialAutoFire(options: URLSearchParams) {
  const override = options.get('autofire')
  if (override === 'on' || override === 'off') return override === 'on'
  try {
    return localStorage.getItem(autoFireKey) !== 'off'
  } catch {
    return true
  }
}

export function initialEncounters(options: URLSearchParams) {
  const override = options.get('event')
  if (override === 'off' || override === 'on') return override === 'on'
  try {
    return localStorage.getItem(encountersKey) !== 'off'
  } catch {
    return true
  }
}

export function initialCraft(options: URLSearchParams): CraftKind {
  const override = options.get('craft')
  if (override === 'boat' || override === 'helicopter') return override
  try {
    return localStorage.getItem(craftKey) === 'helicopter' ? 'helicopter' : 'boat'
  } catch {
    return 'boat'
  }
}

export function initialWeather(options: URLSearchParams): WeatherMode {
  const override = options.get('weather')
  if (isWeatherMode(override)) return override
  try {
    const saved = localStorage.getItem(weatherKey)
    if (isWeatherMode(saved)) return saved
  } catch {
    // Storage can be blocked on private or offline pages.
  }
  return 'storm'
}

export function initialBoat(options: URLSearchParams): BoatModelId {
  const override = options.get('boat')
  if (isBoatModel(override)) return override
  try {
    const saved = localStorage.getItem(boatKey)
    if (isBoatModel(saved)) return saved
  } catch {
    // Storage can be blocked on private or offline pages.
  }
  return 'rescue'
}

export function initialHeli(options: URLSearchParams): HelicopterModelId {
  const override = options.get('heli')
  if (isHelicopterModel(override)) return override
  try {
    const saved = localStorage.getItem(heliKey)
    if (isHelicopterModel(saved)) return saved
  } catch {
    // Storage can be blocked on private or offline pages.
  }
  return 'rescue'
}

function saveSetting(key: string, param: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Storage can be blocked on private or offline pages.
  }
  const url = new URL(location.href)
  if (!url.searchParams.has(param)) return
  url.searchParams.delete(param)
  try {
    history.replaceState(history.state, '', url)
  } catch {
    // Some browsers disallow changing file URLs.
  }
}

function saveCraft(kind: CraftKind) {
  saveSetting(craftKey, 'craft', kind)
}

function saveEncounters(enabled: boolean) {
  saveSetting(encountersKey, 'event', enabled ? 'on' : 'off')
}

type Pointer = { x: number; y: number }

export class Controls {
  readonly helm: Helm = { thrust: 0, turn: 0, climb: 0 }
  private readonly keys = new Set<string>()
  private readonly fingers = new Map<number, Pointer>()
  private readonly touch?: ReturnType<typeof touchControls>
  private hidden = false
  private stopped = false
  private suspended = false
  private drawUntil = 0
  private lastCursor = 0
  private winchPending = false
  private readonly sound: StormAudio

  private readonly encounterSwitch = document.querySelector<HTMLInputElement>('#encounters')!
  private readonly autoFireSwitch = document.querySelector<HTMLInputElement>('#autofire')!

  private readonly craftInputs = [
    ...document.querySelectorAll<HTMLInputElement>('input[name="craft"]'),
  ]
  private readonly weatherInputs = [
    ...document.querySelectorAll<HTMLInputElement>('input[name="weather"]'),
  ]
  private readonly boatInputs = [
    ...document.querySelectorAll<HTMLInputElement>('input[name="boat"]'),
  ]
  private readonly heliInputs = [
    ...document.querySelectorAll<HTMLInputElement>('input[name="heli"]'),
  ]

  get encounters() {
    return this.encounterSwitch.checked
  }

  get craft(): CraftKind {
    return this.craftInputs.find((input) => input.checked)?.value === 'helicopter'
      ? 'helicopter'
      : 'boat'
  }

  get weather(): WeatherMode {
    const value = this.weatherInputs.find((input) => input.checked)?.value
    return isWeatherMode(value) ? value : 'storm'
  }

  get boat(): BoatModelId {
    const value = this.boatInputs.find((input) => input.checked)?.value
    return isBoatModel(value) ? value : 'rescue'
  }

  get heli(): HelicopterModelId {
    const value = this.heliInputs.find((input) => input.checked)?.value
    return isHelicopterModel(value) ? value : 'rescue'
  }

  // Whether the gun aims and fires by itself at a threat to rescuer or craft.
  get autoFire() {
    return this.autoFireSwitch.checked
  }

  // Held trigger from the keyboard or the touch fire button.
  get firing() {
    return this.keys.has('KeyQ') || Boolean(this.touch?.firing)
  }

  private syncArmed() {
    const spec = this.craft === 'boat' ? boatSpecs[this.boat] : helicopterSpecs[this.heli]
    this.touch?.setArmed(Boolean(spec.gun))
  }

  // True once per press of the winch button or key.
  takeWinch() {
    const pending = this.winchPending
    this.winchPending = false
    return pending
  }

  /** Drop every held key, pointer and touch input without changing settings. */
  clearInput() {
    this.keys.clear()
    this.fingers.clear()
    this.touch?.clear()
    this.winchPending = false
  }

  /** Suspend game input while a modal summary is open. */
  setSuspended(suspended: boolean) {
    this.suspended = suspended
    if (suspended) this.clearInput()
    this.sound.pause(this.paused)
    this.drawUntil = performance.now() + 690
  }

  constructor(
    canvas: HTMLCanvasElement,
    camera: Chase,
    sound: StormAudio,
    storm: Lightning,
    encounters: boolean,
    craft: CraftKind,
    weather: WeatherMode = 'storm',
    boat: BoatModelId = 'rescue',
    heli: HelicopterModelId = 'rescue',
    autoFire = true,
  ) {
    this.sound = sound
    const wake = () => {
      this.drawUntil = performance.now() + 690
      canvas.classList.remove('idle')
      clearTimeout(this.lastCursor)
      this.lastCursor = window.setTimeout(() => canvas.classList.add('idle'), 2000)
    }
    const settings = document.getElementById('settings')!
    const button = document.getElementById('settings-button')!
    const panel = document.getElementById('settings-panel')!
    const showSettings = (open: boolean) => {
      panel.hidden = !open
      button.setAttribute('aria-expanded', String(open))
    }
    button.addEventListener('click', () => {
      showSettings(panel.hidden)
      if (panel.hidden) canvas.focus({ preventScroll: true })
    })
    const dismiss = (event: Event) => {
      if (!panel.hidden && !settings.contains(event.target as Node)) showSettings(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    this.encounterSwitch.checked = encounters
    this.autoFireSwitch.checked = autoFire
    const autoFireChanged = () => {
      saveSetting(autoFireKey, 'autofire', this.autoFire ? 'on' : 'off')
      wake()
      notify(
        this.autoFire
          ? 'Tembak otomatis aktif · senapan membidik hiu, pterosaurus, dan spinosaurus yang mengancam · Q tembak manual'
          : 'Tembak otomatis mati · tahan Q untuk menembak manual',
        2800,
      )
    }
    this.autoFireSwitch.addEventListener('change', autoFireChanged)
    const changed = () => {
      saveEncounters(this.encounters)
      wake()
      if (panel.hidden) notify(this.encounters ? 'Fenomena langka aktif' : 'Fenomena langka nonaktif')
    }
    this.encounterSwitch.addEventListener('change', changed)
    for (const input of this.craftInputs) input.checked = input.value === craft
    const craftChanged = () => {
      saveCraft(this.craft)
      this.touch?.setLift(this.craft === 'helicopter')
      this.syncArmed()
      wake()
      const armed = Boolean(
        this.craft === 'boat' ? boatSpecs[this.boat].gun : helicopterSpecs[this.heli].gun,
      )
      const fireHint = armed ? ' · Q Tembak' : ''
      notify(
        this.craft === 'helicopter'
          ? `Helikopter\nW/S Maju/mundur · A/D Belok · Shift Naik · C Turun · G Derek${fireHint}`
          : `Perahu${fireHint}`,
        this.craft === 'helicopter' ? 3600 : 1800,
      )
    }
    for (const input of this.craftInputs) input.addEventListener('change', craftChanged)
    for (const input of this.weatherInputs) input.checked = input.value === weather
    const weatherChanged = () => {
      const mode = this.weather
      saveSetting(weatherKey, 'weather', mode)
      wake()
      if (mode === 'random') notify('Cuaca acak · berganti tiap 42–78 detik', 2800)
      else {
        const spec = weatherSpecs[mode as WeatherKind]
        notify(`Cuaca: ${spec.label} · ${spec.description}`, 2800)
      }
    }
    for (const input of this.weatherInputs) input.addEventListener('change', weatherChanged)
    for (const input of this.boatInputs) input.checked = input.value === boat
    const boatChanged = () => {
      const next = this.boat
      saveSetting(boatKey, 'boat', next)
      wake()
      const spec = boatSpecs[next]
      this.syncArmed()
      notify(
        `Model perahu: ${spec.name} · ${spec.uiDetail}${spec.gun ? ' · Q Tembak' : ''}`,
        3200,
      )
    }
    for (const input of this.boatInputs) input.addEventListener('change', boatChanged)
    for (const input of this.heliInputs) input.checked = input.value === heli
    const heliChanged = () => {
      const next = this.heli
      saveSetting(heliKey, 'heli', next)
      wake()
      const spec = helicopterSpecs[next]
      this.syncArmed()
      notify(
        `Model helikopter: ${spec.name} · ${spec.uiDetail}${spec.gun ? ' · Q Tembak' : ''}`,
        3400,
      )
    }
    for (const input of this.heliInputs) input.addEventListener('change', heliChanged)
    const requestWinch = () => {
      if (this.craft === 'helicopter') this.winchPending = true
      else notify('Derek ada di helikopter · Tekan T untuk beralih')
    }
    wake()
    if (
      matchMedia('(pointer: coarse)').matches ||
      new URLSearchParams(location.search).get('controls') === 'touch'
    ) {
      this.touch = touchControls(camera, () => sound.unlock(), wake, requestWinch)
      this.touch.setLift(craft === 'helicopter')
      this.syncArmed()
    }
    const resetCamera = () => {
      camera.reset()
      this.touch?.sync()
    }
    const clear = () => {
      this.keys.clear()
      this.fingers.clear()
      this.touch?.clear()
    }
    document.addEventListener('visibilitychange', () => {
      this.hidden = document.hidden
      clear()
      sound.pause(this.paused)
      wake()
    })
    window.addEventListener('blur', clear)
    window.addEventListener('resize', wake)
    window.addEventListener('keydown', (event) => {
      if (this.suspended) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const key = event.code
      if (key === 'Space' && settings.contains(event.target as Node)) return
      if (key === 'Escape' && !panel.hidden) {
        showSettings(false)
        canvas.focus({ preventScroll: true })
        return
      }
      if (
        ![
          'KeyW',
          'KeyA',
          'KeyS',
          'KeyD',
          'KeyQ',
          'KeyV',
          'KeyR',
          'KeyF',
          'KeyH',
          'KeyE',
          'KeyL',
          'KeyM',
          'KeyT',
          'KeyC',
          'KeyG',
          'ShiftLeft',
          'ShiftRight',
          'Space',
          'ArrowUp',
          'ArrowLeft',
          'ArrowRight',
          'ArrowDown',
          'Escape',
        ].includes(key)
      )
        return
      if (key !== 'Escape') event.preventDefault()
      this.keys.add(key)
      if (event.repeat) return
      wake()
      if (key !== 'KeyM' && key !== 'Escape' && key !== 'KeyE') sound.unlock()
      switch (key) {
        case 'KeyE':
          this.encounterSwitch.checked = !this.encounters
          changed()
          break
        case 'KeyV':
          this.autoFireSwitch.checked = !this.autoFire
          autoFireChanged()
          break
        case 'KeyT': {
          const next = this.craft === 'boat' ? 'helicopter' : 'boat'
          for (const input of this.craftInputs) input.checked = input.value === next
          craftChanged()
          break
        }
        case 'KeyG':
          requestWinch()
          break
        case 'KeyH':
          window.dispatchEvent(new Event('storm-help'))
          break
        case 'KeyF':
          if (document.fullscreenElement) void document.exitFullscreen()
          else if (document.fullscreenEnabled)
            void document.documentElement
              .requestFullscreen()
              .catch(() => notify('Layar penuh tidak tersedia.'))
          else notify('Gunakan mode layar penuh browser.')
          break
        case 'KeyR':
          resetCamera()
          break
        case 'KeyM':
          notify(sound.toggle() ? 'Suara aktif' : 'Suara mati')
          break
        case 'KeyL':
          storm.enabled = !storm.enabled
          notify(storm.enabled ? 'Petir aktif' : 'Petir mati')
          break
        case 'Space':
          this.stopped = !this.stopped
          sound.pause(this.paused)
          notify(this.stopped ? 'Jeda · Tekan Spasi untuk lanjut' : '')
          break
      }
    })
    window.addEventListener('keyup', (event) => this.keys.delete(event.code))
    canvas.addEventListener('pointerdown', (e) => {
      if (this.suspended) return
      wake()
      sound.unlock()
      canvas.focus({ preventScroll: true })
      if (document.pointerLockElement === canvas) return
      canvas.setPointerCapture(e.pointerId)
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    })
    canvas.addEventListener('pointermove', (e) => {
      wake()
      if (document.pointerLockElement === canvas) {
        camera.pan(e.movementX, e.movementY)
        return
      }
      const p = this.fingers.get(e.pointerId)
      if (!p) return
      const x = e.clientX,
        y = e.clientY
      if (this.fingers.size === 2) {
        for (const [id, b] of this.fingers)
          if (id !== e.pointerId) {
            const old = Math.max(1, Math.hypot(b.x - p.x, b.y - p.y))
            const dist = Math.max(1, Math.hypot(b.x - x, b.y - y))
            camera.zoom(Math.log(old / dist))
            this.touch?.sync()
          }
      } else {
        camera.pan(x - p.x, y - p.y)
      }
      p.x = x
      p.y = y
    })
    const release = (e: PointerEvent) => {
      this.fingers.delete(e.pointerId)
    }
    canvas.addEventListener('pointerup', release)
    canvas.addEventListener('pointercancel', release)
    canvas.addEventListener('lostpointercapture', release)
    canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    canvas.addEventListener('dblclick', () => {
      if (document.pointerLockElement) document.exitPointerLock()
      else if (canvas.requestPointerLock) void canvas.requestPointerLock()?.catch(resetCamera)
      else resetCamera()
    })
    canvas.addEventListener(
      'wheel',
      (e) => {
        wake()
        camera.zoom(e.deltaY * (e.deltaMode === 1 ? 0.037 : 0.00125))
        this.touch?.sync()
        e.preventDefault()
      },
      { passive: false },
    )
  }

  get paused() {
    return this.stopped || this.hidden || this.suspended
  }
  get needsDraw() {
    return !this.paused || performance.now() < this.drawUntil
  }

  sample() {
    const held = (key: string, arrow: string) => Number(this.keys.has(key) || this.keys.has(arrow))
    this.helm.thrust = clamp(
      held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown') + (this.touch?.helm.thrust ?? 0),
      -1,
      1,
    )
    this.helm.climb = clamp(
      held('ShiftLeft', 'ShiftRight') - held('KeyC', 'KeyC') + (this.touch?.helm.climb ?? 0),
      -1,
      1,
    )
    this.helm.turn = clamp(
      held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + (this.touch?.helm.turn ?? 0),
      -1,
      1,
    )
    return this.helm
  }
}
