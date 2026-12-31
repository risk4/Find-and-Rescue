import { touchControls } from './touch.ts'
import { clamp } from './math.ts'
import type { CameraMode, Chase } from './camera.ts'
import type { CraftKind } from './craft.ts'
import type { Helm } from './vessel.ts'
import type { StormAudio } from '../atmosphere/audio.ts'
import type { Lightning } from '../atmosphere/lightning.ts'
import {
  boatSpecs,
  helicopterSpecs,
  isArmedCraft,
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
import {
  forestWeatherSpecs,
  isForestWeatherMode,
  type ForestWeatherMode,
} from './forest-weather.ts'
import { isLandVehicleModel, landVehicleSpecs, type LandVehicleModel } from './land-vehicle.ts'
import { drawEnvironmentThumb } from '../landing/hero-art.ts'
import { loadLandingStats } from '../landing/stats.ts'
import { formatForestTime } from '../forest/hud.ts'
import {
  forestMissionSeconds,
  forestThreatModeSpecs,
  isForestThreatMode,
  type ForestThreatMode,
} from './forest-threats.ts'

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
const difficultyKey = 'storm-passage.difficulty'
const creatureStyleKey = 'storm-passage.creature-style'
const forestWeatherKey = 'storm-passage.forest-weather'
const forestThreatKey = 'storm-passage.forest-threats'
const landVehicleKey = 'storm-passage.land-vehicle'
export type CreatureStyle = 'monster' | 'realistic'
import type { Difficulty } from '../rescue/difficulty.ts'
import { chooseEnvironment, initialEnvironment, type EnvironmentKind } from './environment.ts'

export function initialCreatureStyle(options: URLSearchParams): CreatureStyle {
  const value = options.get('creature')
  if (value === 'monster' || value === 'realistic') return value
  try {
    const saved = localStorage.getItem(creatureStyleKey)
    if (saved === 'monster' || saved === 'realistic') return saved
  } catch {
    // Storage can be blocked on private or offline pages.
  }
  return 'monster'
}

export function initialDifficulty(options: URLSearchParams): Difficulty {
  const value = options.get('difficulty')
  if (value === 'relaxed' || value === 'standard' || value === 'extreme') return value
  try {
    const saved = localStorage.getItem(difficultyKey)
    if (saved === 'relaxed' || saved === 'standard' || saved === 'extreme') return saved
  } catch {
    // Storage can be blocked on private or offline pages.
  }
  return 'standard'
}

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

export function initialForestWeather(options: URLSearchParams): ForestWeatherMode {
  const override = options.get('forestWeather')
  if (isForestWeatherMode(override)) return override
  try {
    const saved = localStorage.getItem(forestWeatherKey)
    if (isForestWeatherMode(saved)) return saved
  } catch {
    // Storage can be blocked on private or offline pages.
  }
  return 'clear'
}

export function initialForestThreatMode(options: URLSearchParams): ForestThreatMode {
  const override = options.get('forestThreats')
  if (isForestThreatMode(override)) return override
  try {
    const saved = localStorage.getItem(forestThreatKey)
    if (isForestThreatMode(saved)) return saved
  } catch {
    // Storage can be blocked on private or offline pages.
  }
  return 'creature'
}

export function initialLandVehicle(options: URLSearchParams): LandVehicleModel {
  const override = options.get('vehicle')
  if (isLandVehicleModel(override)) return override
  try {
    const saved = localStorage.getItem(landVehicleKey)
    if (isLandVehicleModel(saved)) return saved
  } catch {
    // Storage can be blocked on private or offline pages.
  }
  return 'f150'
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
  private settingsOpen = false
  private startLocked = true
  private landingAmbient = false
  private drawUntil = 0
  private lastCursor = 0
  private winchPending = false
  private readonly sound: StormAudio
  private readonly forestMode: boolean
  private readonly resetView: () => void
  private readonly toggleView: () => CameraMode = () => 'chase'
  private readonly wakeView: () => void
  private readonly beginMission: () => void = () => {}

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
  private readonly difficultyInputs = [
    ...document.querySelectorAll<HTMLInputElement>('input[name="difficulty"]'),
  ]
  private readonly creatureStyleInputs = [
    ...document.querySelectorAll<HTMLInputElement>('input[name="creature-style"]'),
  ]
  private readonly forestWeatherInputs = [
    ...document.querySelectorAll<HTMLInputElement>('input[name="forest-weather"]'),
  ]
  private readonly forestThreatInputs = [
    ...document.querySelectorAll<HTMLInputElement>('input[name="forest-threats"]'),
  ]
  private readonly landVehicleInputs = [
    ...document.querySelectorAll<HTMLInputElement>('input[name="land-vehicle"]'),
  ]

  get encounters() {
    return this.encounterSwitch.checked
  }

  get difficulty(): Difficulty {
    const value = this.difficultyInputs.find((input) => input.checked)?.value
    return value === 'relaxed' || value === 'extreme' ? value : 'standard'
  }

  get creatureStyle(): CreatureStyle {
    return this.creatureStyleInputs.find((input) => input.checked)?.value === 'realistic'
      ? 'realistic'
      : 'monster'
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

  get forestWeather(): ForestWeatherMode {
    const value = this.forestWeatherInputs.find((input) => input.checked)?.value
    return isForestWeatherMode(value) ? value : 'clear'
  }

  get forestThreatMode(): ForestThreatMode {
    const value = this.forestThreatInputs.find((input) => input.checked)?.value
    return isForestThreatMode(value) ? value : 'creature'
  }

  get landVehicle(): LandVehicleModel {
    const value = this.landVehicleInputs.find((input) => input.checked)?.value
    return isLandVehicleModel(value) ? value : 'f150'
  }

  get boat(): BoatModelId {
    const value = this.boatInputs.find((input) => input.checked)?.value
    return isBoatModel(value) ? value : 'rescue'
  }

  get heli(): HelicopterModelId {
    const value = this.heliInputs.find((input) => input.checked)?.value
    return isHelicopterModel(value) ? value : 'rescue'
  }

  // Whether armed craft aim and fire their gun and torpedoes by themselves.
  get autoFire() {
    return this.autoFireSwitch.checked
  }

  // Held trigger from the keyboard or the touch fire button.
  get firing() {
    return this.keys.has('KeyQ') || Boolean(this.touch?.firing)
  }

  private get armed() {
    if (this.forestMode) return Boolean(landVehicleSpecs[this.landVehicle].armed)
    const spec = this.craft === 'boat' ? boatSpecs[this.boat] : helicopterSpecs[this.heli]
    return isArmedCraft(spec)
  }

  private syncArmed() {
    this.touch?.setArmed(this.armed)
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

  /** Lock a fresh mission behind its explicit start screen. */
  requireStart() {
    this.startLocked = true
    this.stopped = false
    this.suspended = true
    const screen = document.getElementById('start-screen')!
    screen.hidden = false
    window.dispatchEvent(new Event('landing-show-home'))
    ;(document.getElementById('start-button') as HTMLButtonElement).focus({ preventScroll: true })
    this.clearInput()
    this.sound.pause(true)
    this.drawUntil = performance.now() + 690
  }

  /** Hide the landing/start screen and begin the prepared mission immediately. */
  startPreparedMission() {
    this.beginMission()
  }

  /** Toggle manual pause from the Space key or HUD pause button. */
  togglePause() {
    this.stopped = !this.stopped
    if (this.stopped) this.clearInput()
    this.sound.pause(this.paused)
    this.wakeView()
    notify(this.stopped ? 'Jeda · Tekan Spasi untuk lanjut' : '')
    return this.paused
  }

  /** Recenter the chase camera behind the active craft. */
  resetCamera() {
    this.resetView()
    this.wakeView()
  }

  /** Toggle between the chase camera and the first-person POV camera. */
  toggleCamera() {
    const mode = this.toggleView()
    window.dispatchEvent(new CustomEvent<CameraMode>('storm-camera', { detail: mode }))
    this.wakeView()
    return mode
  }

  /** Suspend game input while a modal summary is open. */
  setSuspended(suspended: boolean) {
    this.suspended = suspended || this.startLocked
    if (this.suspended) this.clearInput()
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
    difficulty: Difficulty = 'standard',
  ) {
    this.sound = sound
    const wake = () => {
      this.drawUntil = performance.now() + 690
      canvas.classList.remove('idle')
      clearTimeout(this.lastCursor)
      this.lastCursor = window.setTimeout(() => canvas.classList.add('idle'), 2000)
    }
    this.wakeView = wake
    const startScreen = document.getElementById('start-screen')!
    const startButton = document.getElementById('start-button')!
    const setLandingAmbient = (enabled: boolean) => {
      this.landingAmbient = enabled && this.startLocked
      startScreen.classList.toggle('landing-live-scene', this.landingAmbient)
      document.body.classList.toggle('landing-active', this.landingAmbient)
      window.dispatchEvent(new CustomEvent('landing-ambient', { detail: this.landingAmbient }))
    }
    setLandingAmbient(true)
    window.addEventListener('landing-show-home', () => {
      setLandingAmbient(true)
      this.wakeView()
    })
    const environment = initialEnvironment(new URLSearchParams(location.search))
    this.forestMode = environment === 'forest'
    document.body.classList.toggle('environment-forest', this.forestMode)
    const status = document.getElementById('environment-status')
    if (status) {
      status.textContent = this.forestMode
        ? `Mode hutan: kendarai kendaraan darat, pilih ancaman hutan (makhluk hidup, kendaraan tempur, atau campuran), dan bertahan ${forestMissionSeconds / 60} menit. Cuaca, ancaman, dan kendaraan dapat diganti lewat Pengaturan.`
        : 'Mode laut: selamatkan 5 korban yang hanyut dan kembali ke pangkalan. Cuaca dan kendaraan dapat diganti kapan saja lewat Pengaturan.'
    }
    const startTitle = document.getElementById('start-title')
    if (startTitle) startTitle.textContent = this.forestMode ? 'Siap menjelajah hutan?' : 'Siap untuk misi?'
    const environmentInputs = [...document.querySelectorAll<HTMLInputElement>('input[name="environment"]')]
    for (const input of environmentInputs) input.checked = input.value === environment
    for (const input of environmentInputs) input.addEventListener('change', () => {
      if (input.checked && (input.value === 'sea' || input.value === 'forest')) {
        chooseEnvironment(input.value as EnvironmentKind)
        location.reload()
      }
    })
    const startPreparedMission = () => {
      this.startLocked = false
      setLandingAmbient(false)
      startScreen.hidden = true
      this.setSuspended(false)
      canvas.focus({ preventScroll: true })
      sound.unlock()
      wake()
    }
    this.beginMission = startPreparedMission
    startButton.addEventListener('click', startPreparedMission)
    let landingNight = false
    for (const thumb of document.querySelectorAll<HTMLCanvasElement>('[data-env-thumb]')) {
      const kind = thumb.dataset.envThumb === 'forest' ? 'forest' : 'sea'
      drawEnvironmentThumb(thumb, kind)
    }

    const themeBtn = document.getElementById('landing-theme-btn')
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        landingNight = !landingNight
        themeBtn.setAttribute('aria-checked', String(landingNight))
        startScreen.classList.toggle('landing-night', landingNight)
      })
    }

    const soundBtn = document.getElementById('landing-sound-btn')
    const syncLandingSound = (active: boolean) => {
      if (!soundBtn) return
      soundBtn.setAttribute('aria-pressed', String(active))
      soundBtn.setAttribute('aria-label', active ? 'Suara aktif' : 'Suara mati')
      soundBtn.innerHTML = active
        ? '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 9.5v5h4l5 4.2V5.3L7 9.5H3Zm13.4 2.5a4.5 4.5 0 0 0-2.4-4v8a4.5 4.5 0 0 0 2.4-4Zm-2.4-8.3v2.1a7 7 0 0 1 0 12.4v2.1a9 9 0 0 0 0-16.6Z" /></svg>'
        : '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 9.5v5h4l5 4.2V5.3L7 9.5H3Zm13.6 2.5 2.7 2.7-1.4 1.4-2.7-2.7-2.7 2.7-1.4-1.4 2.7-2.7-2.7-2.7 1.4-1.4 2.7 2.7 2.7-2.7 1.4 1.4-2.7 2.7Z" /></svg>'
    }
    if (soundBtn) {
      soundBtn.addEventListener('click', () => {
        const active = sound.toggle()
        syncLandingSound(active)
        notify(active ? 'Suara aktif' : 'Suara mati')
      })
    }

    const renderLandingStats = () => {
      const stats = loadLandingStats()
      const grid = document.getElementById('landing-stats-grid')
      if (grid) {
        const mins = Math.floor(stats.bestForestSec / 60)
        const secs = Math.floor(stats.bestForestSec % 60)
        const bestTime = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
        grid.innerHTML = `
          <div class="landing-metric"><small>Total Misi</small><b>${stats.missions}</b></div>
          <div class="landing-metric"><small>Misi Berhasil</small><b>${stats.wins}</b></div>
          <div class="landing-metric"><small>Korban Selamat</small><b>${stats.rescued}</b></div>
          <div class="landing-metric"><small>Rekor Hutan</small><b>${bestTime}</b></div>
        `
      }
      const rankList = document.getElementById('landing-rank-list')
      if (rankList) {
        if (!stats.records.length) {
          rankList.innerHTML = `
            <div class="landing-rank-row"><span>Belum ada catatan misi</span><strong>Mulai Sekarang</strong></div>
            <div class="landing-rank-row"><span>Target Hutan</span><strong>Bertahan ${formatForestTime(forestMissionSeconds)}</strong></div>
            <div class="landing-rank-row"><span>Target Lautan</span><strong>Selamatkan 5 Korban</strong></div>
          `
        } else {
          rankList.innerHTML = stats.records
            .slice(0, 4)
            .map((rec, i) => {
              const label = rec.mode === 'forest' ? 'Hutan' : 'Lautan'
              const statusText = rec.outcome === 'success' ? 'Berhasil' : 'Selesai'
              return `<div class="landing-rank-row"><span>#${i + 1} · ${label} (${rec.vehicle})</span><strong>${statusText} · ${rec.kills} ancaman</strong></div>`
            })
            .join('')
        }
      }
    }
    renderLandingStats()
    window.addEventListener('landing-stats-updated', renderLandingStats)

    const navBtns = [...document.querySelectorAll<HTMLButtonElement>('.landing-nav-btn[data-landing-tab]')]
    const landingPanels = [...document.querySelectorAll<HTMLElement>('[data-landing-panel]')]
    const setLandingTab = (tab: string) => {
      if (tab === 'play') {
        setLandingTab('home')
        startButton.click()
        return
      }
      const target = tab === 'stats' || tab === 'rank' || tab === 'about' ? tab : 'home'
      if (target === 'stats' || target === 'rank') renderLandingStats()
      for (const btn of navBtns) {
        if (btn.dataset.landingTab === target) btn.setAttribute('aria-current', 'page')
        else btn.removeAttribute('aria-current')
      }
      for (const panelEl of landingPanels) {
        panelEl.hidden = panelEl.dataset.landingPanel !== target
      }
    }
    for (const el of document.querySelectorAll<HTMLElement>('[data-landing-tab]')) {
      el.addEventListener('click', () => {
        const tab = el.dataset.landingTab
        if (tab) setLandingTab(tab)
      })
    }
    window.addEventListener('landing-show-home', () => setLandingTab('home'))
    const settings = document.getElementById('settings')!
    const button = document.getElementById('settings-button')!
    const panel = document.getElementById('settings-panel')!
    const notice = document.getElementById('notice')
    const pauseNotice = 'Game dijeda · pengaturan terbuka'
    const showSettings = (open: boolean) => {
      if (open === !panel.hidden) return
      panel.hidden = !open
      button.setAttribute('aria-expanded', String(open))
      // Opening the settings drawer pauses the mission and releases held input;
      // closing it resumes unless the player paused manually or a modal is up.
      this.settingsOpen = open
      this.clearInput()
      this.sound.pause(this.paused)
      this.drawUntil = performance.now() + 690
      if (open) {
        notify(pauseNotice, 0)
      } else if (notice?.innerText === pauseNotice) {
        if (this.stopped) notify('Jeda · Tekan Spasi untuk lanjut', 0)
        else if (this.hidden) notify('Game dijeda · tab tidak aktif', 0)
        else notify('')
      }
    }
    button.addEventListener('click', () => {
      showSettings(panel.hidden)
      if (panel.hidden) canvas.focus({ preventScroll: true })
    })
    // The forest "Bantuan" entry inside the drawer closes it before opening the help panel.
    window.addEventListener('storm-settings-close', () => showSettings(false))
    const dismiss = (event: Event) => {
      if (!panel.hidden && !settings.contains(event.target as Node)) showSettings(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    this.encounterSwitch.checked = encounters
    this.autoFireSwitch.checked = autoFire
    for (const input of this.difficultyInputs) input.checked = input.value === difficulty
    for (const input of this.difficultyInputs) input.addEventListener('change', () => {
      const value = this.difficulty
      saveSetting(difficultyKey, 'difficulty', value)
      wake()
      notify(`Tingkat kesulitan: ${{ relaxed: 'Santai', standard: 'Standar', extreme: 'Ekstrem' }[value]} · berlaku pada misi berikutnya`, 2600)
    })
    const creatureStyle = initialCreatureStyle(new URLSearchParams(location.search))
    for (const input of this.creatureStyleInputs) input.checked = input.value === creatureStyle
    for (const input of this.creatureStyleInputs) input.addEventListener('change', () => {
      const value = this.creatureStyle
      saveSetting(creatureStyleKey, 'creature', value)
      wake()
      notify(`Makhluk laut: ${value === 'monster' ? 'belut leviathan' : 'belut moray raksasa'} · berlaku pada misi berikutnya`, 3000)
    })
    const autoFireChanged = () => {
      saveSetting(autoFireKey, 'autofire', this.autoFire ? 'on' : 'off')
      wake()
      notify(
        this.autoFire
          ? this.forestMode
            ? 'Tembak otomatis aktif · senjata terpilih membidik ancaman hutan dari segala arah · Q tembak manual · 1/2/3 pilih senjata'
            : this.armed
              ? 'Tembak otomatis aktif · senapan dan torpedo membidik hiu, pterosaurus, dan spinosaurus yang mengancam · Q tembak manual'
              : 'Tembak otomatis aktif · model penyelamat tanpa senjata, pilih model tempur untuk memakainya'
          : this.forestMode
            ? 'Tembak otomatis mati · tahan Q untuk menembak manual di kendaraan tempur'
            : this.armed
              ? 'Tembak otomatis mati · tahan Q atau tombol Tembak untuk menembak manual'
              : 'Tembak otomatis mati · model penyelamat tanpa senjata',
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
      this.touch?.setLift(!this.forestMode && this.craft === 'helicopter')
      this.syncArmed()
      wake()
      const fireHint = this.armed ? ' · Q Tembak' : ''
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
    const forestWeather = initialForestWeather(new URLSearchParams(location.search))
    for (const input of this.forestWeatherInputs) input.checked = input.value === forestWeather
    for (const input of this.forestWeatherInputs) input.addEventListener('change', () => {
      const mode = this.forestWeather
      saveSetting(forestWeatherKey, 'forestWeather', mode)
      wake()
      const spec = forestWeatherSpecs[mode]
      notify(`Cuaca hutan: ${spec.label} · ${spec.description}`, 2800)
    })
    const forestThreatMode = initialForestThreatMode(new URLSearchParams(location.search))
    for (const input of this.forestThreatInputs) input.checked = input.value === forestThreatMode
    for (const input of this.forestThreatInputs) input.addEventListener('change', () => {
      const mode = this.forestThreatMode
      saveSetting(forestThreatKey, 'forestThreats', mode)
      wake()
      const spec = forestThreatModeSpecs[mode]
      notify(`Ancaman hutan: ${spec.label} · ${spec.description} · berlaku pada misi berikutnya`, 3400)
    })
    const landVehicle = initialLandVehicle(new URLSearchParams(location.search))
    for (const input of this.landVehicleInputs) input.checked = input.value === landVehicle
    for (const input of this.landVehicleInputs) input.addEventListener('change', () => {
      const next = this.landVehicle
      saveSetting(landVehicleKey, 'vehicle', next)
      wake()
      this.syncArmed()
      const spec = landVehicleSpecs[next]
      notify(
        `Kendaraan hutan: ${spec.name} · ${spec.armed ? 'bersenjata' : 'tak bersenjata'} · ${spec.maxSpeed} m/s`,
        3000,
      )
    })
    for (const input of this.boatInputs) input.checked = input.value === boat
    const boatChanged = () => {
      const next = this.boat
      saveSetting(boatKey, 'boat', next)
      wake()
      const spec = boatSpecs[next]
      this.syncArmed()
      notify(
        `Model perahu: ${spec.name} · ${spec.uiDetail}${isArmedCraft(spec) ? ' · Q Tembak' : ''}`,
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
        `Model helikopter: ${spec.name} · ${spec.uiDetail}${isArmedCraft(spec) ? ' · Q Tembak' : ''}`,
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
      this.touch.setLift(!this.forestMode && craft === 'helicopter')
      this.syncArmed()
    }
    const resetCamera = () => {
      camera.reset()
      this.touch?.sync()
    }
    this.resetView = resetCamera
    this.toggleView = () => camera.toggleMode()
    const clear = () => {
      this.keys.clear()
      this.fingers.clear()
      this.touch?.clear()
    }
    document.addEventListener('visibilitychange', () => {
      this.hidden = document.hidden
      clear()
      sound.pause(this.paused)
      if (this.hidden) {
        this.drawUntil = 0
        notify('Game dijeda · tab tidak aktif', 0)
      } else {
        notify('')
        wake()
      }
    })
    window.addEventListener('blur', clear)
    window.addEventListener('resize', wake)
    window.addEventListener('keydown', (event) => {
      if (this.startLocked) {
        if (event.code === 'Enter' || event.code === 'Space') {
          event.preventDefault()
          startButton.click()
        }
        return
      }
      if (this.suspended) return
      if (this.settingsOpen) {
        if (event.code === 'Escape') {
          showSettings(false)
          canvas.focus({ preventScroll: true })
        }
        return
      }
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
          'KeyX',
          'Digit1',
          'Digit2',
          'Digit3',
          'Digit4',
          'KeyP',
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
          if (this.forestMode) break
          this.encounterSwitch.checked = !this.encounters
          changed()
          break
        case 'KeyV':
          this.autoFireSwitch.checked = !this.autoFire
          autoFireChanged()
          break
        case 'Digit1':
        case 'Digit2':
        case 'Digit3':
        case 'Digit4': {
          if (!this.forestMode) break
          const weapon =
            key === 'Digit1'
              ? 'primary'
              : key === 'Digit2'
                ? 'secondary'
                : key === 'Digit3'
                  ? 'tow'
                  : 'all'
          window.dispatchEvent(new CustomEvent('storm-forest-weapon', { detail: weapon }))
          break
        }
        case 'KeyX':
          if (!this.forestMode) break
          window.dispatchEvent(new CustomEvent('storm-forest-weapon', { detail: 'cycle' }))
          break
        case 'KeyT': {
          if (this.forestMode) break
          const next = this.craft === 'boat' ? 'helicopter' : 'boat'
          for (const input of this.craftInputs) input.checked = input.value === next
          craftChanged()
          break
        }
        case 'KeyG':
          if (this.forestMode) break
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
        case 'KeyP': {
          const mode = this.toggleCamera()
          notify(
            mode === 'pov'
              ? 'Kamera POV aktif · seret untuk melihat, R memusatkan'
              : 'Kamera belakang aktif',
            2200,
          )
          break
        }
        case 'KeyR':
          resetCamera()
          break
        case 'KeyM': {
          const active = sound.toggle()
          syncLandingSound(active)
          notify(active ? 'Suara aktif' : 'Suara mati')
          break
        }
        case 'KeyL':
          if (this.forestMode) break
          storm.enabled = !storm.enabled
          notify(storm.enabled ? 'Petir aktif' : 'Petir mati')
          break
        case 'Space':
          this.togglePause()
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
    return this.stopped || this.hidden || this.suspended || this.settingsOpen
  }
  get needsDraw() {
    return this.landingAmbient || !this.paused || performance.now() < this.drawUntil
  }

  get landingActive() {
    return this.landingAmbient && this.startLocked && !this.hidden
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
