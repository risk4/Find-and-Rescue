import type { CameraMode } from '../simulation/camera.ts'
import type { CraftKind } from '../simulation/craft.ts'
import { LiveAnnouncer } from './live-region.ts'
import { total, type Event, type Hint, type Rescue } from './rescue.ts'
import type { SharkEvent } from './sharks.ts'
import type { PterosaurEvent } from './pterosaurs.ts'
import type { SpinosaurusEvent } from './spinosauruses.ts'
import type { EelEvent } from './eels.ts'

const hints: Record<Hint, [string, string]> = {
  offRoute: ['Anda menjauh dari korban', 'Putar mengikuti panah oranye di bagian atas layar menuju korban terdekat.'],
  far: ['Terlalu jauh dari area pencarian', 'Korban terdekat lebih dari 900 m. Ikuti panah oranye untuk kembali ke rute penyelamatan.'],
  idle: ['Kendaraan berhenti', 'Tekan W untuk maju (helikopter: W maju, Shift naik) lalu ikuti panah oranye.'],
  slow: ['Kurangi kecepatan', 'Korban sudah dekat. Tekan S untuk memperlambat perahu agar korban bisa diangkat.'],
  winch: ['Turunkan derek', 'Melayanglah rendah di atas korban lalu tekan G agar keranjang turun ke air. Setelah menyentuh korban, derek naik otomatis.'],
}

interface HelpCopy {
  controls: string[]
  unarmed: string
  armed: string
  threats: string
  threatsUnarmed: string
}

const help: Record<CraftKind, HelpCopy> = {
  boat: {
    controls: [
      '<b>W / S</b> Percepat atau perlambat · <b>A / D</b> Belok',
      'Dekati korban dengan <b>pelan</b> (di bawah ±17 kn) sampai jaraknya kurang dari 16 m.',
    ],
    unarmed:
      'Rescue 45 adalah perahu penyelamat tanpa senjata: fokus pada kecepatan dan kelincahan untuk menjemput korban serta menghindari ancaman.',
    armed:
      'Model tempur <b>RB-S III</b>: tahan <b>Q</b> atau tombol <b>Tembak</b> untuk menembak senapan mesin ke arah haluan. Tembak otomatis (tombol <b>V</b> atau Setelan) membidik hiu, pterosaurus, dan spinosaurus yang mengancam serta meluncurkan torpedo anti-kapal selam ke sasaran bawah laut; menahan Q tetap menembak manual.',
    threats:
      '<b>Hiu</b> mengitari korban, <b>Pterosaurus</b> menukik ke korban atau kendaraan, <b>Spinosaurus</b> menyerang korban atau perahu, dan <b>Belut raksasa</b> menyerang kendaraan saja. Ancaman bisa bertambah jika misi berlarut; mode kesulitan dapat diubah lewat Setelan. Serangan berulang menurunkan integritas kendaraan; tekan Perbaikan untuk memulihkannya. Tembak dari model tempur atau dekati korban agar hiu mundur.',
    threatsUnarmed:
      '<b>Hiu</b> mengitari korban, <b>Pterosaurus</b> menukik ke korban atau kendaraan, <b>Spinosaurus</b> menyerang korban atau perahu, dan <b>Belut raksasa</b> menyerang kendaraan saja. Ancaman bisa bertambah jika misi berlarut; mode kesulitan dapat diubah lewat Setelan. Serangan berulang menurunkan integritas kendaraan; tekan Perbaikan untuk memulihkannya. Andalkan kecepatan dan kelincahan; dekati korban agar hiu mundur.',
  },
  helicopter: {
    controls: [
      '<b>W / S</b> Maju atau mundur · <b>A / D</b> Belok · <b>Shift</b> Naik · <b>C</b> Turun',
      'Melayang di atas korban, tekan <b>G</b> untuk menurunkan keranjang ke air dan tahan sampai korban masuk keranjang; derek naik sendiri setelah korban terambil.',
    ],
    unarmed:
      'Helikopter Rescue adalah helikopter SAR tanpa senjata: fokus pada kecepatan dan manuver untuk menjangkau korban serta menghindari ancaman.',
    armed:
      'Model tempur <b>MH-60R/CG</b>, <b>Apache</b>, dan <b>Ka-52</b>: tahan <b>Q</b> atau tombol <b>Tembak</b> untuk menembak senapan mesin ke arah haluan. Tembak otomatis (tombol <b>V</b> atau Setelan) membidik hiu, pterosaurus, dan spinosaurus yang mengancam serta meluncurkan torpedo anti-kapal selam ke sasaran bawah laut; menahan Q tetap menembak manual.',
    threats:
      '<b>Hiu</b> mengitari korban, <b>Pterosaurus</b> menukik ke korban atau helikopter, <b>Spinosaurus</b> menyerang korban atau perahu, dan <b>Belut raksasa</b> menyerang kendaraan saja. Ancaman bertambah jika misi berlarut; pilih tingkat kesulitan di Setelan. Serangan berulang menurunkan integritas kendaraan; tekan Perbaikan untuk memulihkannya. Tembak dari model tempur atau dekati korban agar hiu mundur.',
    threatsUnarmed:
      '<b>Hiu</b> mengitari korban, <b>Pterosaurus</b> menukik ke korban atau helikopter, <b>Spinosaurus</b> menyerang korban atau perahu, dan <b>Belut raksasa</b> menyerang kendaraan saja. Ancaman bertambah jika misi berlarut; pilih tingkat kesulitan di Setelan. Serangan berulang menurunkan integritas kendaraan; tekan Perbaikan untuk memulihkannya. Andalkan kecepatan dan manuver; dekati korban agar hiu mundur.',
  },
}

export function craftHelp(craft: CraftKind, armed: boolean): string[] {
  const copy = help[craft]
  return [
    ...copy.controls,
    armed ? copy.armed : copy.unarmed,
    armed ? copy.threats : copy.threatsUnarmed,
  ]
}

export interface ThreatCounts {
  sharks: number
  pterosaurs: number
  spinosaurus: number
  eels: number
}

export interface MissionSummary {
  saved: number
  lost: number
  seconds: number
  kills: number
  /** The active craft was destroyed by repeated predator attacks. */
  destroyed?: boolean
}

export interface HudActions {
  /** Called when the player returns to the main menu from the mission summary. */
  menu?: () => void
  /** Called when the player asks to start a fresh mission. */
  restart?: () => void
  /** Toggle pause and return the resulting paused state. */
  pause?: () => boolean
  /** Toggle the chase / first-person POV camera and return the new mode. */
  camera?: () => CameraMode | void
  /** Switch the rescue siren on or off. */
  siren?: (on: boolean) => void
  /** Repair hull damage/refuel the craft. */
  repair?: () => void
}

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

function format(meters: number) {
  if (!Number.isFinite(meters)) return '—'
  return meters < 1000 ? Math.round(meters) + ' m' : (meters / 1000).toFixed(1) + ' km'
}

export function formatMissionTime(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`
}

/** Live sea-craft readings for the Lautan HUD. */
export interface HudTelemetry {
  x: number
  z: number
  heading: number
  altitude: number
  fuel: number
  /** Hull damage fraction: 0 is pristine, 1 is destroyed. */
  integrity: number
  throttle: number
  maxSpeedKmh: number
  threats: readonly { x: number; z: number }[]
}

export function formatSeaSpeed(metersPerSecond: number) {
  const safe = Number.isFinite(metersPerSecond) ? Math.abs(metersPerSecond) : 0
  return `${Math.round(safe * 3.6)} km/j`
}

export function formatSeaElevation(meters: number) {
  const safe = Number.isFinite(meters) ? Math.max(0, meters) : 0
  return `${Math.round(safe)} m`
}

export function formatSeaFuel(fuel: number) {
  const safe = Number.isFinite(fuel) ? Math.max(0, Math.min(1, fuel)) : 0
  return `${Math.round(safe * 100)}%`
}

function seaIntegrityPercent(damage: number) {
  const safe = Number.isFinite(damage) ? Math.max(0, Math.min(1, damage)) : 0
  return Math.round((1 - safe) * 100)
}

export function formatSeaIntegrity(damage: number) {
  return `${seaIntegrityPercent(damage)}%`
}

export function seaIntegrityLevel(damage: number): 'ok' | 'warn' | 'danger' {
  const percent = seaIntegrityPercent(damage)
  return percent > 60 ? 'ok' : percent > 30 ? 'warn' : 'danger'
}

export interface SeaThreatBanner {
  visible: boolean
  title: string
  copy: string
  detail: string
}

/** Threat wording for the Lautan alert card, matching the rescue HUD mockup. */
export function seaThreatBanner(counts: ThreatCounts | number, lost: number): SeaThreatBanner {
  const c: ThreatCounts =
    typeof counts === 'number'
      ? { sharks: counts, pterosaurs: 0, spinosaurus: 0, eels: 0 }
      : counts
  const labels: string[] = []
  if (c.sharks) labels.push(`${c.sharks} hiu`)
  if (c.pterosaurs) labels.push(`${c.pterosaurs} pterosaurus`)
  if (c.spinosaurus) labels.push(`${c.spinosaurus} spinosaurus`)
  if (c.eels) labels.push(`${c.eels} belut raksasa`)
  const active = c.sharks + c.pterosaurs + c.spinosaurus + c.eels
  const detail = `${labels.length ? labels.join(' · ') : '0 hiu'}${lost ? ` · ${lost} hilang` : ''}`
  if (!active && !lost) return { visible: false, title: '', copy: '', detail }
  const title = c.sharks
    ? 'Hiu di Sekitar'
    : c.pterosaurs
      ? 'Pterosaurus di Sekitar'
      : c.spinosaurus
        ? 'Spinosaurus di Sekitar'
        : c.eels
          ? 'Belut Raksasa di Sekitar'
          : 'Korban Hilang'
  const copy = active
    ? lost > 0
      ? `Ancaman masih ada di sekitar. ${lost} korban hilang; lindungi korban lainnya.`
      : 'Ancaman telah ditemukan dan korban punya kesempatan diselamatkan.'
    : `${lost} korban telah hilang. Selesaikan misi dan kembali ke pangkalan.`
  return { visible: true, title, copy, detail }
}

const TAU = Math.PI * 2
const MAP_RANGE = 760
// Stylised chart islands fixed in world space around the rescue sector.
const ISLANDS = [
  { x: -455, z: -360, rx: 118, rz: 68, rot: 0.38 },
  { x: 510, z: -250, rx: 86, rz: 124, rot: -0.3 },
  { x: 330, z: 445, rx: 136, rz: 74, rot: 0.22 },
  { x: -430, z: 420, rx: 78, rz: 56, rot: -0.45 },
  { x: 80, z: -640, rx: 58, rz: 40, rot: 0.18 },
]

export interface FocusRestoreTarget {
  readonly isConnected: boolean
  readonly hidden: boolean
  closest(selector: string): unknown
  getClientRects(): ArrayLike<unknown>
}

/** True only when the original control is still visible and focusable. */
export function canRestoreFocus(opener: FocusRestoreTarget | null) {
  return Boolean(
    opener &&
      opener.isConnected &&
      !opener.hidden &&
      !opener.closest('[hidden]') &&
      opener.getClientRects().length > 0,
  )
}

type HudEvent = Event | SharkEvent | PterosaurEvent | SpinosaurusEvent | EelEvent

// The mission read-out, the guidance tooltips, the help panel and the
// end-of-mission summary dialog.
export class Hud {
  private readonly root = el('hud')
  private readonly arrow = el<HTMLElement>('hud-arrow')
  private readonly distance = el('hud-distance')
  private readonly targetLabel = el('hud-target-label')
  private readonly elevation = el('hud-elevation')
  private readonly fuel = el('hud-fuel')
  private readonly fuelBar = el('hud-fuel-bar')
  private readonly integrity = el('hud-integrity')
  private readonly integrityBar = el('hud-integrity-bar')
  private readonly missionCount = el('hud-mission-count')
  private readonly saved = el('hud-saved')
  private readonly threat = el('hud-threat')
  private readonly threatTitle = el('hud-threat-title')
  private readonly threatCopy = el('hud-threat-copy')
  private readonly threatValue = el('hud-threat-value')
  private readonly speed = el('hud-speed')
  private readonly pace = el('hud-pace')
  private readonly speedoValue = el('hud-speedo-value')
  private readonly speedoArc = el('hud-speedo-arc')
  private readonly throttle = el('hud-throttle')
  private readonly throttleThumb = el('hud-throttle-thumb')
  private readonly minimap = el<HTMLCanvasElement>('hud-minimap')
  private readonly minimapCtx = this.minimap.getContext('2d')
  private readonly pauseButton = el<HTMLButtonElement>('hud-pause')
  private readonly fullscreenButton = el<HTMLButtonElement>('hud-fullscreen')
  private readonly actionCamera = el<HTMLButtonElement>('hud-action-camera')
  private readonly actionSiren = el<HTMLButtonElement>('hud-action-siren')
  private readonly actionRepair = el<HTMLButtonElement>('hud-action-repair')
  private readonly actionHelp = el<HTMLButtonElement>('hud-action-help')
  private readonly tip = el('tip')
  private readonly announcer = el('announcer')
  private readonly urgentAnnouncer = el('urgent-announcer')
  private readonly panel = el('help-panel')
  private readonly helpButton = el<HTMLButtonElement>('help-button')
  private readonly helpClose = el<HTMLButtonElement>('help-close')
  private readonly summary = el('summary')
  private readonly summaryTitle = el('summary-title')
  private readonly summaryText = el('summary-text')
  private readonly summarySaved = el('summary-saved')
  private readonly summaryLost = el('summary-lost')
  private readonly summaryTime = el('summary-time')
  private readonly summaryKills = el('summary-kills')
  private readonly summaryVerdict = el('summary-verdict')
  private readonly summaryMenu = el<HTMLButtonElement>('summary-menu')
  private readonly summaryRestart = el<HTMLButtonElement>('summary-restart')
  private readonly actions: HudActions
  private readonly live = new LiveAnnouncer()
  private tipTimer = 0
  private helpOpener: HTMLElement | null = null
  private summaryOpener: HTMLElement | null = null
  private summaryVisible = false
  private craft: CraftKind = 'boat'
  private armed = false
  private sirenOn = false
  private lastText = ''

  constructor(actions: HudActions = {}) {
    this.actions = actions
    for (const button of [
      this.helpButton,
      this.helpClose,
      this.pauseButton,
      this.fullscreenButton,
      this.actionCamera,
      this.actionSiren,
      this.actionRepair,
      this.actionHelp,
    ]) {
      button.addEventListener('keydown', (e) => {
        // Let Space activate the focused HUD button instead of toggling pause twice.
        if (e.code === 'Space') e.stopPropagation()
      })
    }
    this.helpButton.addEventListener('click', () => this.toggleHelp())
    this.helpClose.addEventListener('click', () => this.toggleHelp(false))
    this.actionHelp.addEventListener('click', () => this.toggleHelp())
    this.pauseButton.addEventListener('click', () => {
      if (!this.actions.pause) return
      this.syncPause(this.actions.pause())
    })
    const syncFullscreen = () => {
      const active = Boolean(document.fullscreenElement)
      this.fullscreenButton.dataset.active = String(active)
      this.fullscreenButton.setAttribute('aria-pressed', String(active))
      this.fullscreenButton.setAttribute('aria-label', active ? 'Keluar layar penuh' : 'Layar penuh')
    }
    document.addEventListener('fullscreenchange', syncFullscreen)
    this.fullscreenButton.addEventListener('click', () => {
      if (document.fullscreenElement) void document.exitFullscreen()
      else if (document.fullscreenEnabled)
        void document.documentElement.requestFullscreen().catch(() => {
          this.say('info', 'Layar penuh', 'Layar penuh tidak tersedia pada browser ini.', 3000)
        })
      else this.say('info', 'Layar penuh', 'Gunakan mode layar penuh browser.', 3000)
    })
    this.actionCamera.addEventListener('click', () => {
      const mode = this.actions.camera?.()
      if (mode === 'pov') {
        this.setCameraMode('pov')
        this.say(
          'info',
          'Kamera POV',
          'Sudut pandang pengemudi. Seret untuk melihat sekitar, R memusatkan kamera.',
          2600,
        )
      } else if (mode === 'chase') {
        this.setCameraMode('chase')
        this.say('info', 'Kamera belakang', 'Sudut kamera kembali di belakang kendaraan.', 2200)
      } else {
        this.say('info', 'Kamera dipusatkan', 'Sudut kamera kembali di belakang kendaraan.', 2200)
      }
    })
    window.addEventListener('storm-camera', (event) => {
      this.setCameraMode((event as CustomEvent<CameraMode>).detail)
    })
    this.actionSiren.addEventListener('click', () => {
      this.setSiren(!this.sirenOn)
      this.actions.siren?.(this.sirenOn)
    })
    this.actionRepair.addEventListener('click', () => {
      this.actions.repair?.()
    })
    window.addEventListener('storm-help', () => this.toggleHelp())
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape') return
      if (this.summaryVisible) {
        e.preventDefault()
        this.closeSummary(false)
        this.actions.menu?.()
        return
      }
      if (!this.panel.hidden) this.toggleHelp(false)
    })
    this.summaryMenu.addEventListener('click', () => {
      this.closeSummary(false)
      this.actions.menu?.()
    })
    this.summaryRestart.addEventListener('click', () => {
      this.closeSummary(false)
      this.actions.restart?.()
    })
    this.summary.addEventListener('keydown', (e) => {
      // Keep keyboard focus inside the modal dialog.
      if (e.code === 'Tab') {
        const first = this.summaryMenu
        const last = this.summaryRestart
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      } else if (e.code === 'Space' || e.code === 'Enter') {
        // Let the focused summary button activate without reaching game keys.
        e.stopPropagation()
      }
    })
    this.tip.addEventListener('click', () => this.hideTip())
  }

  get summaryOpen() {
    return this.summaryVisible
  }

  show() {
    this.root.hidden = false
    this.helpButton.hidden = false
    this.update(null, 0, 'boat', 'PELAN')
    this.say('info', 'Misi penyelamatan', 'Ikuti panah oranye ke korban terdekat. Tekan H atau tombol ? untuk bantuan.', 9000)
  }

  /** Clear transient read-outs before a fresh mission starts. */
  reset() {
    clearTimeout(this.tipTimer)
    this.hideTip()
    this.lastText = ''
    this.summaryVisible = false
    this.summary.hidden = true
    this.summaryOpener = null
    this.summary.dataset.outcome = ''
    this.threatValue.dataset.auto = 'false'
    this.autoFiring = false
    this.setSiren(false)
    this.actions.siren?.(false)
    this.syncPause(false)
  }

  /** Reflect the active camera mode on the HUD camera button. */
  setCameraMode(mode: CameraMode) {
    const pov = mode === 'pov'
    this.actionCamera.setAttribute('aria-pressed', String(pov))
    this.actionCamera.setAttribute(
      'aria-label',
      pov ? 'Kamera POV aktif, kembali ke kamera belakang' : 'Ganti ke kamera POV',
    )
    this.actionCamera.title = pov ? 'Kamera POV aktif (P)' : 'Ganti kamera POV (P)'
  }

  private setSiren(on: boolean) {
    this.sirenOn = on
    this.actionSiren.setAttribute('aria-pressed', String(on))
  }

  private syncPause(paused: boolean) {
    this.pauseButton.dataset.paused = String(paused)
    this.pauseButton.setAttribute('aria-pressed', String(paused))
    this.pauseButton.setAttribute('aria-label', paused ? 'Lanjutkan permainan' : 'Jeda permainan')
    this.pauseButton.title = paused ? 'Lanjutkan (Spasi)' : 'Jeda (Spasi)'
  }

  toggleHelp(open = this.panel.hidden) {
    if (open) {
      if (this.panel.hidden) {
        const active = document.activeElement
        this.helpOpener =
          active instanceof HTMLElement && active !== document.body ? active : this.helpButton
      }
      this.panel.hidden = false
      this.helpButton.setAttribute('aria-expanded', 'true')
      this.renderHelp()
      this.helpClose.focus({ preventScroll: true })
      return
    }

    this.panel.hidden = true
    this.helpButton.setAttribute('aria-expanded', 'false')
    const opener = this.helpOpener
    this.helpOpener = null
    if (opener && canRestoreFocus(opener)) opener.focus({ preventScroll: true })
    else this.helpButton.focus({ preventScroll: true })
  }

  private renderHelp() {
    const lines = craftHelp(this.craft, this.armed)
    el('help-craft').innerHTML = lines.map((l) => '<li>' + l + '</li>').join('')
    el('help-title').textContent = this.craft === 'boat' ? 'Bantuan · Perahu' : 'Bantuan · Helikopter'
  }

  setCraft(craft: CraftKind) {
    this.craft = craft
    if (!this.panel.hidden) this.renderHelp()
  }

  private auto = false
  private autoFiring = false

  setAutoFire(on: boolean) {
    this.auto = on
    if (!this.panel.hidden) this.renderHelp()
  }

  setAutoFiring(on: boolean) {
    if (on === this.autoFiring) return
    this.autoFiring = on
    this.threatValue.dataset.auto = String(on)
  }

  setArmed(armed: boolean) {
    this.armed = armed
    if (!this.panel.hidden) this.renderHelp()
  }

  say(
    kind: 'info' | 'warn' | 'good',
    title: string,
    text: string,
    ms = 7000,
    urgent = false,
  ) {
    this.tip.dataset.kind = kind
    el('tip-title').textContent = title
    el('tip-text').textContent = text
    this.tip.hidden = false
    // Restart the fade so a repeated tip is noticed.
    this.tip.classList.remove('in')
    void this.tip.offsetWidth
    this.tip.classList.add('in')
    clearTimeout(this.tipTimer)
    this.tipTimer = window.setTimeout(() => this.hideTip(), ms)
    this.announce(`${title}. ${text}`, urgent)
  }

  private announce(text: string, urgent: boolean) {
    const region = urgent ? this.urgentAnnouncer : this.announcer
    this.live.announce(region, text)
  }

  private hideTip() {
    this.tip.classList.remove('in')
    this.tip.hidden = true
  }

  /** Show the end-of-mission summary once every survivor is handled and the craft is home. */
  showSummary(stats: MissionSummary) {
    if (!this.panel.hidden) this.toggleHelp(false)
    const title = stats.destroyed
      ? 'Kendaraan tidak dapat melanjutkan'
      : stats.lost === 0
        ? 'Semua korban selamat'
        : stats.saved === 0
          ? 'Misi belum berhasil'
          : 'Misi selesai'
    const outcome = stats.destroyed
      ? 'failed'
      : stats.lost === 0
        ? 'success'
        : stats.saved === 0
          ? 'failed'
          : 'mixed'
    this.summary.dataset.outcome = outcome
    this.summaryTitle.textContent = title
    this.summaryText.textContent = stats.destroyed
      ? `Kendaraan hancur setelah terus diserang ancaman laut. ${stats.saved} dari ${total} korban berhasil diselamatkan dan ${stats.lost} korban hilang.`
      : `Kendaraan sudah kembali ke pangkalan. ${stats.saved} dari ${total} korban berhasil diselamatkan dan ${stats.lost} korban hilang.`
    this.summarySaved.textContent = `${stats.saved}/${total}`
    this.summaryLost.textContent = String(stats.lost)
    this.summaryTime.textContent = formatMissionTime(stats.seconds)
    this.summaryKills.textContent = String(stats.kills)
    this.summaryVerdict.textContent = stats.destroyed
      ? this.armed
        ? 'Kendaraan hancur sebelum misi selesai. Coba lagi, tembak ancaman lebih awal, dan tekan Perbaikan untuk memulihkan kondisi.'
        : 'Kendaraan hancur sebelum misi selesai. Coba lagi, jauhi ancaman, dan tekan Perbaikan untuk memulihkan kondisi.'
      : stats.lost === 0
        ? 'Semua korban aman. Laut kembali tenang untuk misi berikutnya.'
        : stats.saved === 0
          ? this.armed
            ? 'Tidak ada korban yang berhasil diselamatkan. Coba lagi dan tembak ancaman lebih awal.'
            : 'Tidak ada korban yang berhasil diselamatkan. Coba lagi dan jemput korban lebih cepat.'
          : 'Sebagian korban berhasil diselamatkan. Coba lagi untuk menyelamatkan semuanya.'
    const active = document.activeElement
    this.summaryOpener =
      active instanceof HTMLElement && active !== document.body && active !== this.summaryRestart
        ? active
        : this.helpButton
    this.summary.hidden = false
    this.summaryVisible = true
    this.summaryRestart.focus({ preventScroll: true })
    this.announce(
      `${title}. ${this.summaryText.textContent} Waktu misi ${formatMissionTime(stats.seconds)}. Pilih Main lagi untuk memulai misi baru atau Menu Utama untuk kembali ke menu utama.`,
      false,
    )
  }

  /** Close the summary; optionally restore focus to where it was opened from. */
  closeSummary(restoreFocus = true) {
    if (!this.summaryVisible) return
    this.summaryVisible = false
    this.summary.hidden = true
    this.summary.dataset.outcome = ''
    const opener = this.summaryOpener
    this.summaryOpener = null
    if (!restoreFocus) return
    if (opener && canRestoreFocus(opener)) opener.focus({ preventScroll: true })
    else this.helpButton.focus({ preventScroll: true })
  }

  events(list: HudEvent[]) {
    for (const e of list) {
      if (e.type === 'hint') this.say('warn', hints[e.hint][0], hints[e.hint][1])
      else if (e.type === 'saved')
        this.say('good', 'Korban diselamatkan!', `${e.count} dari ${total} korban sudah selamat.`, 5000)
      else if (e.type === 'lost')
        this.say('warn', 'Korban hilang', `Predator sudah menyerang satu korban. ${e.count} korban hilang.`, 8000, true)
      else if (e.type === 'done')
        this.say(
          'good',
          'Misi selesai',
          'Semua korban berhasil diselamatkan. Kendaraan kembali ke pangkalan secara otomatis; ringkasan misi tampil setelah tiba.',
          12000,
        )
      else if (e.type === 'home')
        this.say('good', 'Tiba di pangkalan', 'Misi penyelamatan selesai. Ringkasan misi ditampilkan.', 12000)
      else if (e.type === 'over')
        this.say(
          'warn',
          'Misi selesai dengan korban hilang',
          `${e.saved} dari ${total} korban selamat · ${e.lost} korban hilang. Kendaraan kembali ke pangkalan secara otomatis.`,
          12000,
          true,
        )
      else if ('pterosaur' in e) this.pterosaurEvent(e)
      else if ('spinosaurus' in e) this.spinosaurusEvent(e)
      else if ('eel' in e) this.eelEvent(e)
      else if ('shark' in e) this.sharkEvent(e)
    }
  }

  private pterosaurEvent(e: PterosaurEvent) {
    if (e.type === 'wounded') return
    const where = e.target === 'victim' ? 'korban' : e.target === 'boat' ? 'perahu' : 'helikopter'
    if (e.type === 'threat') {
      const title = e.target === 'victim' ? 'Pterosaurus mengincar korban' : `Pterosaurus membidik ${where}`
      const text =
        this.armed && this.auto
          ? 'Senapan membidik pterosaurus secara otomatis. Tahan Q atau tombol Tembak untuk menembak manual.'
          : this.armed
            ? 'Arahkan haluan ke arah pterosaurus dan tahan Q atau tombol Tembak.'
            : `Pterosaurus bersiap menukik ke arah ${where}. Pilih model tempur agar dapat ditembak.`
      this.say('warn', title, text, 8000, true)
    } else if (e.type === 'strike') {
      this.say(
        'warn',
        'Pterosaurus menukik!',
        this.armed
          ? 'Tembak pterosaurus sekarang sebelum mencapai sasarannya.'
          : `Pterosaurus menukik ke arah ${where}. Jauhilah atau selesaikan penyelamatan segera.`,
        6000,
        true,
      )
    } else if (e.type === 'attack') {
      if (e.target === 'victim')
        this.say(
          'warn',
          'Korban diserang pterosaurus!',
          this.armed
            ? 'Pterosaurus mencengkeram satu korban. Tembak pterosaurus berikutnya lebih awal dari model tempur.'
            : 'Pterosaurus mencengkeram satu korban. Jauhilah dan selamatkan korban berikutnya lebih cepat.',
          8000,
          true,
        )
      else
        this.say(
          'warn',
          'Pterosaurus menyerang kendaraan!',
          this.armed
            ? `Pterosaurus menyerang ${where} Anda. Tembak atau segera menjauh.`
            : `Pterosaurus menyerang ${where} Anda. Segera menjauh dan hindari jalur serangannya.`,
          7000,
          true,
        )
    } else if (e.type === 'killed') {
      this.say('good', 'Pterosaurus dijatuhkan', 'Ancaman udara telah dihentikan.', 5000)
    }
  }

  private spinosaurusEvent(e: SpinosaurusEvent) {
    if (e.type === 'wounded') return
    if (e.type === 'threat') {
      const title =
        e.target === 'victim' ? 'Spinosaurus mendekati korban' : 'Spinosaurus mengejar perahu'
      const text =
        this.armed && this.auto
          ? 'Senapan membidik spinosaurus secara otomatis. Tahan Q atau tombol Tembak untuk menembak manual.'
          : this.armed
            ? 'Arahkan haluan ke arah spinosaurus dan tahan Q atau tombol Tembak.'
            : e.target === 'victim'
              ? 'Selamatkan korban sebelum spinosaurus mencapainya, atau pilih model tempur agar dapat ditembak.'
              : 'Jauhi spinosaurus atau pilih model tempur agar dapat ditembak dari perahu maupun helikopter.'
      this.say('warn', title, text, 8000, true)
    } else if (e.type === 'attack') {
      if (e.target === 'victim')
        this.say(
          'warn',
          'Spinosaurus menyerang korban!',
          this.armed
            ? 'Spinosaurus mencapai satu korban. Tembak spinosaurus berikutnya lebih awal dari model tempur.'
            : 'Spinosaurus mencapai satu korban. Jauhi spinosaurus dan selamatkan korban berikutnya lebih cepat.',
          8000,
          true,
        )
      else
        this.say(
          'warn',
          'Spinosaurus menabrak perahu!',
          this.armed
            ? 'Kecepatan perahu berkurang. Tembak spinosaurus dari model tempur atau jauhi jalurnya.'
            : 'Kecepatan perahu berkurang. Jauhi jalurnya dan andalkan kecepatan untuk menjauh.',
          7000,
          true,
        )
    } else if (e.type === 'killed') {
      this.say('good', 'Spinosaurus dikalahkan', 'Ancaman raksasa dari laut telah dihentikan.', 6000)
    }
  }

  private eelEvent(e: EelEvent) {
    if (e.type === 'wounded') return
    const name = this.creatureName
    if (e.type === 'threat') {
      this.say(
        'warn',
        `${name} mendekati kendaraan!`,
        this.armed && this.auto
          ? 'Senapan dan torpedo membidik otomatis. Segera menjauh dari jalurnya.'
          : this.armed
            ? 'Arahkan haluan ke arahnya dan tahan Q atau tombol Tembak. Aktifkan tembak otomatis (V) agar torpedo menyerang.'
            : 'Ancaman ini hanya menyerang kendaraan. Menjauh atau gunakan model tempur untuk menembaknya.',
        8000,
        true,
      )
    } else if (e.type === 'attack') {
      this.say(
        'warn',
        `${name} menyerang kendaraan!`,
        this.armed
          ? 'Kendaraan mengalami kerusakan. Menjauh atau balas dengan senapan dan torpedo.'
          : 'Kendaraan mengalami kerusakan. Menjauh dari jalurnya atau gunakan model tempur untuk menembaknya.',
        7000,
        true,
      )
    } else if (e.type === 'killed') {
      this.say('good', `${name} dikalahkan`, 'Ancaman laut raksasa telah dihentikan.', 6000)
    }
  }

  private get creatureName() {
    return document.querySelector<HTMLInputElement>('input[name="creature-style"]:checked')?.value === 'realistic'
      ? 'Belut moray raksasa'
      : 'Belut leviathan'
  }

  private sharkEvent(e: SharkEvent) {
    if (e.type === 'wounded') return
    if (e.type === 'threat')
      this.say(
        'warn',
        'Hiu mendekati korban',
        this.armed && this.auto
          ? 'Senapan membidik hiu secara otomatis. Tahan Q atau tombol Tembak untuk menembak manual.'
          : this.armed
            ? 'Arahkan haluan ke arah hiu dan tahan Q atau tombol Tembak. Dekati korban juga dapat membuat hiu mundur.'
            : 'Dekati korban untuk membuat hiu mundur, atau pilih model tempur agar hiu dapat ditembak.',
        8000,
        true,
      )
    else if (e.type === 'lunge')
      this.say(
        'warn',
        'Hiu menyerang!',
        this.armed
          ? 'Tembak hiu sekarang sebelum korban hilang.'
          : 'Dekati korban dengan cepat untuk membatalkan serangan hiu.',
        6000,
        true,
      )
    else if (e.type === 'killed')
      this.say('good', 'Hiu dikalahkan', 'Ancaman telah dihentikan dan korban punya kesempatan diselamatkan.', 5000)
  }

  private drawMinimap(rescue: Rescue, telemetry?: HudTelemetry) {
    const ctx = this.minimapCtx
    if (!ctx) return
    const size = this.minimap.width
    const half = size * 0.5
    const scale = (half - 16) / MAP_RANGE
    const px = telemetry?.x ?? rescue.base.x
    const pz = telemetry?.z ?? rescue.base.z
    const heading = telemetry?.heading ?? 0

    ctx.clearRect(0, 0, size, size)
    ctx.save()
    ctx.beginPath()
    ctx.arc(half, half, half, 0, TAU)
    ctx.clip()

    const sea = ctx.createRadialGradient(half, half * 0.85, 16, half, half, half)
    sea.addColorStop(0, '#0d2b3f')
    sea.addColorStop(1, '#04111c')
    ctx.fillStyle = sea
    ctx.fillRect(0, 0, size, size)

    // Subtle radar rings and cardinal crosshairs.
    ctx.strokeStyle = 'rgba(154, 208, 246, 0.12)'
    ctx.lineWidth = 1.5
    for (const r of [0.34, 0.67, 0.96]) {
      ctx.beginPath()
      ctx.arc(half, half, half * r, 0, TAU)
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.moveTo(half, 14)
    ctx.lineTo(half, size - 14)
    ctx.moveTo(14, half)
    ctx.lineTo(size - 14, half)
    ctx.stroke()

    const mapPoint = (wx: number, wz: number, clampEdge = false) => {
      let dx = (wx - px) * scale
      let dz = (wz - pz) * scale
      const limit = half - 14
      const dist = Math.hypot(dx, dz)
      if (clampEdge && dist > limit) {
        const s = limit / dist
        dx *= s
        dz *= s
      }
      return { x: half + dx, y: half + dz, clamped: dist > limit }
    }

    // Stylised islands anchored in world coordinates.
    for (const island of ISLANDS) {
      const p = mapPoint(island.x, island.z)
      const rx = island.rx * scale
      const rz = island.rz * scale
      if (Math.hypot(p.x - half, p.y - half) > half + Math.max(rx, rz)) continue
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(island.rot)
      ctx.fillStyle = '#255947'
      ctx.strokeStyle = '#4e916f'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.ellipse(0, 0, rx, rz, 0, 0, TAU)
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }

    // Base marker.
    const base = mapPoint(rescue.base.x, rescue.base.z, true)
    ctx.fillStyle = '#53b7ff'
    ctx.strokeStyle = '#04121e'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.rect(base.x - 5, base.y - 5, 10, 10)
    ctx.fill()
    ctx.stroke()

    // Remaining victims.
    for (const v of rescue.victims) {
      if (v.saved || v.lost) continue
      const p = mapPoint(v.x, v.z, true)
      ctx.fillStyle = '#ffb347'
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.clamped ? 4.5 : 5.5, 0, TAU)
      ctx.fill()
      ctx.strokeStyle = 'rgba(255, 179, 71, 0.35)'
      ctx.lineWidth = 4
      ctx.stroke()
    }

    // Active threats.
    if (telemetry) {
      for (const t of telemetry.threats) {
        const p = mapPoint(t.x, t.z, true)
        ctx.fillStyle = '#ff4a42'
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.clamped ? 4.2 : 5.5, 0, TAU)
        ctx.fill()
        ctx.strokeStyle = 'rgba(255, 74, 66, 0.38)'
        ctx.lineWidth = 4.5
        ctx.stroke()
      }
    }

    // Player navigation chevron at centre, rotated by world heading.
    ctx.save()
    ctx.translate(half, half)
    ctx.rotate(heading)
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#03101a'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(0, -13)
    ctx.lineTo(9, 10)
    ctx.lineTo(0, 5)
    ctx.lineTo(-9, 10)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.restore()

    ctx.restore()
  }

  update(
    rescue: Rescue | null,
    speed: number,
    craft: CraftKind,
    label: string,
    counts: ThreatCounts | number = 0,
    telemetry?: HudTelemetry,
    paused = false,
  ) {
    this.syncPause(paused)
    const kmh = Math.round((Number.isFinite(speed) ? Math.abs(speed) : 0) * 3.6)
    this.speed.textContent = `${kmh} km/j`
    this.speedoValue.textContent = String(kmh)
    const maxKmh = Math.max(40, telemetry?.maxSpeedKmh ?? 100)
    const arc = Math.max(0, Math.min(75, (kmh / maxKmh) * 75))
    this.speedoArc.style.strokeDasharray = `${arc.toFixed(1)} 100`

    const altitude = telemetry?.altitude ?? 0
    this.elevation.textContent = formatSeaElevation(altitude)
    const fuel = telemetry?.fuel ?? 1
    this.fuel.textContent = formatSeaFuel(fuel)
    this.fuel.dataset.low = String(fuel < 0.25)
    this.fuelBar.style.width = `${Math.round(Math.max(0, Math.min(1, fuel)) * 100)}%`
    const integrity = telemetry?.integrity ?? 0
    const integrityText = formatSeaIntegrity(integrity)
    const integrityLevel = seaIntegrityLevel(integrity)
    this.integrity.textContent = integrityText
    this.integrity.dataset.level = integrityLevel
    this.integrityBar.style.width = integrityText
    this.integrityBar.dataset.level = integrityLevel

    const throttle = Math.max(-1, Math.min(1, telemetry?.throttle ?? 0))
    this.throttle.dataset.gear = throttle > 0.08 ? 'F' : throttle < -0.08 ? 'R' : 'N'
    this.throttleThumb.style.bottom = `${(50 + throttle * 32).toFixed(1)}%`

    this.pace.textContent = label
    this.pace.dataset.level = label
    if (craft !== this.craft) this.setCraft(craft)
    if (!rescue) return
    const handled = rescue.saved + rescue.lost
    this.missionCount.textContent = `${handled}/${total}`
    this.saved.textContent = `${rescue.saved} selamat · ${rescue.lost} hilang`
    const banner = seaThreatBanner(counts, rescue.lost)
    // Keep only the single left-side #tip notification popup visible in sea mode.
    this.threat.hidden = true
    this.threatTitle.textContent = banner.title
    this.threatCopy.textContent = banner.copy
    this.threatValue.textContent = banner.detail
    // Once the survivors are all dealt with, the compass leads back to base.
    const text = rescue.home ? 'TIBA' : format(rescue.distance)
    if (text !== this.lastText) {
      this.distance.textContent = text
      this.lastText = text
    }
    this.targetLabel.textContent = rescue.complete ? 'Pangkalan' : 'Korban terdekat'
    this.arrow.style.transform = `rotate(${rescue.home ? 0 : rescue.bearing}rad)`
    this.arrow.dataset.done = String(rescue.complete)
    this.drawMinimap(rescue, telemetry)
  }
}
