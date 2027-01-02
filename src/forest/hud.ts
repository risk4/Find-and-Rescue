import type { CameraMode } from '../simulation/camera.ts'
import {
  forestAirSupportCost,
  forestMissionSeconds,
  forestRepairCost,
} from '../simulation/forest-threats.ts'
import { streamCenterX, terrainHeight, trailCenterX } from '../simulation/terrain.ts'

export interface ForestHudAmmo {
  rounds: number
  magazine: number
  /** Seconds left before an empty gun is ready again; 0 when not reloading. */
  reloading: number
}

export type ForestWeaponId = 'primary' | 'secondary' | 'tow' | 'all'

export interface ForestHudThreatPoint {
  x: number
  z: number
}

export interface ForestHudState {
  remaining: number
  totalSeconds?: number
  vehicle: string
  integrity: number
  fuel?: number
  speed?: number
  maxSpeed?: number
  x?: number
  z?: number
  heading?: number
  paused?: boolean
  threatPoints?: readonly ForestHudThreatPoint[]
  threats: number
  kills: number
  /** Points earned from eliminating threats; funds air support and repairs. */
  points?: number
  /** Points required to call air support; defaults to forestAirSupportCost. */
  airSupportCost?: number
  /** True while the A-10 strike pass is in progress. */
  airSupportActive?: boolean
  /** Ready rounds and reload status of the vehicle's gun; omitted when unarmed. */
  ammo?: ForestHudAmmo
  /** Coaxial machine-gun ammo; omitted on vehicles without a secondary gun. */
  secondaryAmmo?: ForestHudAmmo
  /** TOW launcher state; omitted on vehicles without a launcher. */
  missileAmmo?: ForestHudAmmo
  /** Whether to show the weapon selector on the HUD. */
  weapons?: boolean
  /** Currently selected weapon. */
  selectedWeapon?: ForestWeaponId
}

export interface ForestSummaryStats {
  survived: boolean
  seconds: number
  vehicle: string
  integrity: number
  kills: number
}

export interface ForestHudActions {
  restart: () => void
  pause?: () => boolean
  camera?: () => CameraMode | void
  siren?: (on: boolean) => void
  repair?: () => void
  selectWeapon?: (weapon: ForestWeaponId) => void
  /** Call in the A-10 air strike when the player has enough points. */
  airSupport?: () => void
}

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

export function formatForestTime(seconds: number) {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`
}

/** Ready rounds or the remaining reload pause, as shown in the forest HUD. */
export function formatForestAmmo(ammo: ForestHudAmmo) {
  if (ammo.reloading > 0) {
    // Round the wait up to tenths so the display never reads "0,0 dtk" while still reloading.
    const tenths = Math.ceil(ammo.reloading * 10) / 10
    return `Memuat ${tenths.toFixed(1).replace('.', ',')} dtk`
  }
  if (!Number.isFinite(ammo.magazine)) return '∞'
  return `${Math.max(0, Math.ceil(ammo.rounds))}/${Math.floor(ammo.magazine)}`
}

export function formatForestFuel(fuel: number) {
  const safe = Number.isFinite(fuel) ? Math.max(0, Math.min(1, fuel)) : 0
  return `${Math.round(safe * 100)}%`
}

export function formatForestProgress(remaining: number, totalSeconds = forestMissionSeconds) {
  const total = Math.max(1, totalSeconds)
  const elapsed = Math.max(0, Math.min(total, total - Math.max(0, remaining)))
  return `${Math.round((elapsed / total) * 100)}%`
}

const forestHelpHtml = [
  `<p>Bertahanlah selama ${forestMissionSeconds / 60} menit di hutan. Semakin lama Anda bertahan, gelombang ancaman semakin besar dan datang lebih cepat. Pilih jenis ancaman hutan lewat tombol Setelan sebelum memulai misi: <b>Makhluk hidup</b> (serigala, beruang, harimau Siberia, zombie, malaikat maut, monster rimba, raksasa rimba, dan rhamphorhynchus terbang), <b>Kendaraan tempur</b> (tank T-90M3 dan Merkava Mark IV), atau <b>Campuran</b>. Makhluk hidup mengejar dan menyerang dari jarak dekat, sedangkan rhamphorhynchus menyerang sambil terbang. Turret kendaraan tempur dapat membidik ke segala arah hingga tegak ke atas, jadi rhamphorhynchus yang terbang atau menukik di atas kendaraan tetap bisa ditembak dengan meriam dan senapan mesin. Tank kendaraan tempur berhenti di jarak tembak, memutar turetnya ke arah kendaraan Anda tanpa memutar lambungnya, lalu menembakkan meriam setelah turet membidik tepat dan meriam selesai dimuat ulang; turet T-90M3 berputar sekitar 17°/dtk dengan autoloader 7,5 dtk, sedangkan turet Merkava Mark IV sekitar 30°/dtk dengan pengisi ulang manual 7 dtk. Proyektil yang mendarat di dekat kendaraan mengurangi integritas, jadi teruslah bergerak untuk menghindar. Tank T-90M3 dan Merkava Mark IV berlapis baja: senapan mesin 7,62 mm dan .50 cal memantul, meriam 25/30 mm hanya mengikis armor dengan tembakan beruntun panjang, dan TOW adalah senjata anti-tank utama. Ford F-150 tidak bersenjata sehingga harus mengandalkan kecepatan dan jarak.</p>`,
  '<p>Setiap ancaman yang dieliminasi memberi poin: Serigala 10, Zombie 15, Harimau Siberia 25, Rhamphorhynchus 30, Beruang 35, Malaikat Maut 45, Monster Rimba 55, Tank T-90M3 60, Merkava Mark IV 75, Raksasa Rimba 80. Setelah poin mencapai 100, tombol <b>Bantuan Udara</b> di HUD dapat ditekan untuk memanggil pesawat A-10 Warthog yang mengebom dan menembaki semua ancaman yang tersisa; bila ancaman banyak dan tersebar, A-10 melakukan beberapa lintasan serang hingga semuanya dieliminasi. Setiap panggilan menukarkan 100 poin.</p>',
  '<p>Poin yang sama dipakai untuk tombol <b>Perbaikan</b> di HUD: biaya pemulihan integritas dan pengisian ulang bahan bakar mengikuti tingkat kerusakan serta bahan bakar yang hilang (maksimal 80 poin) dan gratis saat keduanya masih penuh. Jika poin belum cukup, hentikan ancaman terlebih dahulu.</p>',
  '<p>Di 5 detik terakhir, pesawat tempur A-10 Warthog datang sebagai bantuan. Pesawat terbang dengan kecepatan serang dan berbelok dengan bank terbatas; bila ancaman banyak dan tersebar, ia melakukan beberapa lintasan serang hingga semua ancaman hutan tersisa dieliminasi. Meriam GAU-8 30 mm menembakkan peluru berkecepatan tinggi yang dipengaruhi gravitasi, sedangkan bom 500 pon berpemandu dilepas dengan kecepatan pesawat, jatuh karena gravitasi, dan dikoreksi siripnya hingga tepat sasaran. Satu bom yang tepat sasaran sudah cukup menghancurkan tank T-90M3 maupun Merkava Mark IV. Misi berakhir setelah hitungan 05:00 habis dan A-10 selesai membersihkan ancaman; bertahanlah hingga saat itu untuk memenangkan misi dan melihat ucapan selamat.</p>',
  '<p>Panduan ini dapat dibuka kapan saja lewat <b>Pengaturan → Bantuan</b> atau tombol <b>H</b>.</p>',
  '<h3>Kendali</h3>',
  '<ul>',
  '<li><b>W / S</b> Percepat / rem · <b>A / D</b> Kemudi</li>',
  '<li><b>Q</b> Tembak senjata terpilih (tahan) · <b>1 / 2 / 3 / 4</b> Pilih M242 25 mm / M240C 7.62 mm / TOW / semua senjata · <b>X</b> Ganti senjata</li>',
  '<li><b>V</b> Tembak otomatis senjata terpilih untuk ancaman hutan dari segala arah. Saat otomatis, TOW hanya ditembakkan ke raksasa rimba, monster rimba, beruang, harimau, tank T-90M3, atau Merkava Mark IV.</li>',
  '<li><b>P</b> Ganti kamera POV · <b>R</b> Reset kamera · <b>H</b> Bantuan · <b>Spasi</b> Jeda</li>',
  '<li><b>M</b> Suara · <b>F</b> Layar penuh</li>',
  '</ul>',
  '<p>Selongsong bekas memantul dan menggelinding di jalan atau tanah sebelum berhenti.</p>',
  '<h3>Kendaraan, ancaman &amp; cuaca hutan</h3>',
  '<ul>',
  '<li><b>Makhluk hidup</b>, <b>Kendaraan tempur</b>, atau <b>Campuran</b> dapat dipilih lewat tombol Setelan sebelum memulai misi. Tank T-90M3 dan Merkava Mark IV berlapis baja menembaki kendaraan Anda dari jarak jauh; bergeraklah agar proyektilnya meleset.</li>',
  '<li><b>Baja tank</b>: senapan mesin 7,62 mm (M240C) dan .50 cal (Humvee) memantul tanpa merusak tank, dan menabrakkan kendaraan ke tank justru merusak kendaraan Anda. Meriam 25/30 mm butuh tembakan beruntun panjang (sekitar 250 butir tepat sasaran untuk T-90M3 dan 500 butir untuk Merkava Mark IV). TOW adalah senjata anti-tank utama: 2 rudal untuk T-90M3 dan 3 rudal untuk Merkava Mark IV. Satu bom 500 pon A-10 yang tepat sasaran cukup menghancurkan tank T-90M3 maupun Merkava Mark IV. Humvee tidak bisa menghancurkan tank, jadi hindari tank atau andalkan Bantuan Udara.</li>',
  '<li><b>Ford F-150</b> cepat tetapi tak bersenjata · <b>Humvee</b>, <b>Lynx KF41</b>, dan <b>M2 Bradley</b> bersenjata.</li>',
  '<li><b>M2 Bradley</b> membawa meriam M242 25 mm (300 butir), senapan mesin koaksial M240C 7,62 mm (800 butir), dan peluncur rudal ganda BGM-71 TOW (2 rudal siap, muat ulang 12 dtk). Pilih senjata dengan tombol 1–4 atau tombol HUD; opsi Semua menembakkan M242, M240C, dan TOW bersamaan. TOW terbang terkendali ke sasaran terkunci.</li>',
  '<li>Amunisi kendaraan tempur terbatas: Humvee 100 butir, Lynx KF41 200 butir, M2 Bradley 300 butir. Jika habis, senjata dimuat ulang otomatis dengan jeda singkat.</li>',
  '<li>Indikator bahan bakar berada di kanan bawah layar; jika bahan bakar habis, daya dorong dibatasi. Isi ulang lewat tombol <b>Perbaikan</b> (memakai poin).</li>',
  '<li><b>Cerah</b>, <b>Gelap berawan</b>, <b>Kabut</b>, dan <b>Bersalju</b> bisa diganti kapan saja lewat tombol Setelan.</li>',
  '<li>Jika integritas kendaraan habis, eksplorasi berakhir. Asap muncul saat kendaraan mulai rusak parah.</li>',
  '</ul>',
].join('')

const TAU = Math.PI * 2
const FOREST_MAP_RANGE = 220
const TOPO_RES = 256
const TOPO_SPAN = 640

/** Compact forest HUD and the end-of-survival summary. */
export class ForestHud {
  private readonly root = el('forest-hud')
  private readonly time = el('forest-time')
  private readonly vehicle = el('forest-vehicle')
  private readonly integrity = el('forest-integrity')
  private readonly integrityBar = el('forest-integrity-bar')
  private readonly threats = el('forest-threats')
  private readonly kills = el('forest-kills')
  private readonly points = el('forest-points')
  private readonly ammo = el('forest-ammo')
  private readonly secondaryAmmo = el('forest-secondary-ammo')
  private readonly missileAmmo = el('forest-missile-ammo')
  private readonly weapons = el('forest-weapons')
  private readonly weaponPrimary = el<HTMLButtonElement>('forest-weapon-primary')
  private readonly weaponSecondary = el<HTMLButtonElement>('forest-weapon-secondary')
  private readonly weaponTow = el<HTMLButtonElement>('forest-weapon-tow')
  private readonly weaponAll = el<HTMLButtonElement>('forest-weapon-all')
  private readonly progress = el('forest-progress')
  private readonly speedoValue = el('forest-speedo-value')
  private readonly speedoArc = el('forest-speedo-arc')
  private readonly fuelGauge = el('forest-fuel-gauge')
  private readonly fuelGaugeFill = el('forest-fuel-gauge-fill')
  private readonly minimap = el<HTMLCanvasElement>('forest-minimap')
  private readonly minimapCtx = this.minimap.getContext('2d')
  private readonly pauseButton = el<HTMLButtonElement>('forest-pause')
  private readonly fullscreenButton = el<HTMLButtonElement>('forest-fullscreen')
  private readonly actionCamera = el<HTMLButtonElement>('forest-action-camera')
  private readonly actionSiren = el<HTMLButtonElement>('forest-action-siren')
  private readonly actionRepair = el<HTMLButtonElement>('forest-action-repair')
  private readonly airSupport = el<HTMLButtonElement>('forest-action-air')
  private readonly airCost = el('forest-air-cost')
  private readonly repairCost = el('forest-repair-cost')
  private readonly settingsButton = el<HTMLButtonElement>('settings-button')
  private readonly settingsHelpOpen = el<HTMLButtonElement>('settings-help-open')
  private readonly summary = el('forest-summary')
  private readonly comicBurst = el('forest-comic-burst')
  private readonly summaryTitle = el('forest-summary-title')
  private readonly summaryText = el('forest-summary-text')
  private readonly summaryTime = el('forest-summary-time')
  private readonly summaryIntegrity = el('forest-summary-integrity')
  private readonly summaryVehicle = el('forest-summary-vehicle')
  private readonly summaryKills = el('forest-summary-kills')
  private readonly summaryVerdict = el('forest-summary-verdict')
  private readonly restartButton = el<HTMLButtonElement>('forest-summary-restart')
  private readonly helpPanel = el('help-panel')
  private readonly helpButton = el<HTMLButtonElement>('help-button')
  private readonly helpClose = el<HTMLButtonElement>('help-close')
  private readonly actions: ForestHudActions
  private helpOpener: HTMLElement | null = null
  private sirenOn = false
  private topoCanvas: HTMLCanvasElement | null = null
  private topoCtx: CanvasRenderingContext2D | null = null
  private topoCenterX = 0
  private topoCenterZ = 0
  private topoBuilt = false

  constructor(actions: ForestHudActions) {
    this.actions = actions
    for (const button of [
      this.helpButton,
      this.helpClose,
      this.pauseButton,
      this.fullscreenButton,
      this.actionCamera,
      this.actionSiren,
      this.actionRepair,
      this.airSupport,
      this.settingsHelpOpen,
      this.weaponPrimary,
      this.weaponSecondary,
      this.weaponTow,
      this.weaponAll,
    ]) {
      button.addEventListener('keydown', (event) => {
        if (event.code === 'Space') event.stopPropagation()
      })
    }
    this.weaponPrimary.addEventListener('click', () => this.actions.selectWeapon?.('primary'))
    this.weaponSecondary.addEventListener('click', () => this.actions.selectWeapon?.('secondary'))
    this.weaponTow.addEventListener('click', () => this.actions.selectWeapon?.('tow'))
    this.weaponAll.addEventListener('click', () => this.actions.selectWeapon?.('all'))
    this.restartButton.addEventListener('click', () => {
      this.closeSummary()
      this.actions.restart()
    })
    this.helpButton.addEventListener('click', () => this.toggleHelp())
    this.helpClose.addEventListener('click', () => this.toggleHelp(false))
    this.airSupport.addEventListener('click', () => this.actions.airSupport?.())
    this.settingsHelpOpen.addEventListener('click', () => {
      window.dispatchEvent(new Event('storm-settings-close'))
      this.toggleHelp(true)
    })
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
      else if (document.fullscreenEnabled) void document.documentElement.requestFullscreen().catch(() => {})
    })
    this.actionCamera.addEventListener('click', () => {
      const mode = this.actions.camera?.()
      if (mode) this.setCameraMode(mode)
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
    this.helpPanel.addEventListener('keydown', (event) => {
      if (event.code === 'Space' && event.target !== this.helpClose) event.stopPropagation()
    })
    window.addEventListener('storm-help', () => this.toggleHelp())
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Escape' && !this.helpPanel.hidden) {
        event.preventDefault()
        this.toggleHelp(false)
      }
    })
    this.summary.addEventListener('keydown', (event) => {
      if (event.code === 'Tab') {
        event.preventDefault()
        this.restartButton.focus({ preventScroll: true })
      } else if (event.code === 'Space' || event.code === 'Enter') {
        if (event.target !== this.restartButton) event.stopPropagation()
      }
    })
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

  private setSelectedWeapon(weapon: ForestWeaponId) {
    this.weaponPrimary.setAttribute('aria-pressed', String(weapon === 'primary'))
    this.weaponSecondary.setAttribute('aria-pressed', String(weapon === 'secondary'))
    this.weaponTow.setAttribute('aria-pressed', String(weapon === 'tow'))
    this.weaponAll.setAttribute('aria-pressed', String(weapon === 'all'))
  }

  private ammoState(ammo: ForestHudAmmo) {
    return ammo.reloading > 0
      ? 'reload'
      : Math.max(0, Math.ceil(ammo.rounds)) <= Math.max(0, ammo.magazine) * 0.2
        ? 'low'
        : ''
  }

  private syncPause(paused: boolean) {
    this.pauseButton.dataset.paused = String(paused)
    this.pauseButton.setAttribute('aria-pressed', String(paused))
    this.pauseButton.setAttribute('aria-label', paused ? 'Lanjutkan permainan' : 'Jeda permainan')
    this.pauseButton.title = paused ? 'Lanjutkan (Spasi)' : 'Jeda (Spasi)'
  }

  private syncAirSupport(points: number, active: boolean, cost = forestAirSupportCost) {
    const ready = points >= cost && !active
    const state = active ? 'active' : ready ? 'ready' : 'waiting'
    this.points.textContent = String(points)
    this.points.dataset.ready = String(points >= cost)
    this.airSupport.dataset.state = state
    this.airSupport.setAttribute('aria-disabled', String(!ready))
    this.airSupport.setAttribute('aria-busy', String(active))
    this.airSupport.title = active
      ? 'Bantuan udara A-10 Warthog sedang beroperasi'
      : ready
        ? `Panggil bantuan udara A-10 Warthog (${cost} poin)`
        : `Butuh ${cost} poin · kumpulkan dengan menghentikan ancaman (${points}/${cost})`
    this.airSupport.setAttribute(
      'aria-label',
      active
        ? 'Bantuan udara sedang beroperasi'
        : ready
          ? `Bantuan Udara siap dipanggil, ${cost} poin`
          : `Bantuan Udara, butuh ${cost} poin, terkumpul ${points}`,
    )
    this.airCost.textContent = active ? 'Beroperasi…' : `${cost} Poin`
  }

  private syncRepair(points: number, integrity: number, fuel: number) {
    const cost = forestRepairCost(integrity, fuel)
    const full = cost <= 0
    const ready = !full && points >= cost
    const state = full ? 'full' : ready ? 'ready' : 'waiting'
    this.actionRepair.dataset.state = state
    this.actionRepair.setAttribute('aria-disabled', String(!ready))
    this.actionRepair.title = full
      ? 'Integritas & bahan bakar sudah penuh'
      : ready
        ? `Perbaiki integritas & isi ulang bahan bakar (${cost} poin)`
        : `Butuh ${cost} poin · kumpulkan dengan menghentikan ancaman (${points}/${cost})`
    this.actionRepair.setAttribute(
      'aria-label',
      full
        ? 'Perbaikan, integritas dan bahan bakar penuh'
        : ready
          ? `Perbaikan siap, ${cost} poin`
          : `Perbaikan, butuh ${cost} poin, terkumpul ${points}`,
    )
    this.repairCost.textContent = full ? 'Penuh' : `${cost} Poin`
  }

  private toggleHelp(open = this.helpPanel.hidden) {
    if (open) {
      if (this.helpPanel.hidden) {
        const active = document.activeElement
        this.helpOpener =
          active instanceof HTMLElement &&
          active !== document.body &&
          !active.closest('#settings-panel')
            ? active
            : null
      }
      this.helpPanel.hidden = false
      this.helpButton.setAttribute('aria-expanded', 'true')
      el('help-title').textContent = 'Bantuan · Hutan'
      const body = document.getElementById('help-body')
      if (body) body.innerHTML = forestHelpHtml
      else el('help-craft').innerHTML = forestHelpHtml
      this.helpClose.focus({ preventScroll: true })
      return
    }
    this.helpPanel.hidden = true
    this.helpButton.setAttribute('aria-expanded', 'false')
    const opener = this.helpOpener
    this.helpOpener = null
    if (opener?.isConnected) opener.focus({ preventScroll: true })
    else if (this.settingsButton.offsetParent !== null) this.settingsButton.focus({ preventScroll: true })
    else this.helpButton.focus({ preventScroll: true })
  }

  show() {
    this.root.hidden = false
    this.helpButton.hidden = false
  }

  reset() {
    this.summary.hidden = true
    this.summary.dataset.outcome = ''
    this.comicBurst.hidden = true
    this.helpPanel.hidden = true
    this.helpButton.setAttribute('aria-expanded', 'false')
    this.helpOpener = null
    this.ammo.textContent = '—'
    this.ammo.dataset.state = ''
    this.secondaryAmmo.textContent = '—'
    this.secondaryAmmo.dataset.state = ''
    this.secondaryAmmo.hidden = true
    this.missileAmmo.textContent = '—'
    this.missileAmmo.dataset.state = ''
    this.missileAmmo.hidden = true
    this.weapons.hidden = true
    this.setSelectedWeapon('primary')
    this.setSiren(false)
    this.actions.siren?.(false)
    this.syncPause(false)
    this.syncAirSupport(0, false)
    this.syncRepair(0, 0, 1)
  }

  private ensureTopoTile(cx: number, cz: number) {
    if (
      this.topoBuilt &&
      Math.hypot(cx - this.topoCenterX, cz - this.topoCenterZ) < 85
    ) {
      return
    }
    if (!this.topoCanvas && typeof document !== 'undefined') {
      this.topoCanvas = document.createElement('canvas')
      this.topoCanvas.width = TOPO_RES
      this.topoCanvas.height = TOPO_RES
      this.topoCtx = this.topoCanvas.getContext('2d')
    }
    const ctx = this.topoCtx
    if (!ctx) return
    this.topoCenterX = Math.round(cx / 10) * 10
    this.topoCenterZ = Math.round(cz / 10) * 10
    this.topoBuilt = true

    const img = ctx.createImageData(TOPO_RES, TOPO_RES)
    const data = img.data
    const halfSpan = TOPO_SPAN * 0.5
    const step = TOPO_SPAN / TOPO_RES
    for (let iz = 0; iz < TOPO_RES; iz++) {
      const wz = this.topoCenterZ - halfSpan + (iz + 0.5) * step
      const roadX = trailCenterX(wz)
      const creekX = streamCenterX(wz)
      for (let ix = 0; ix < TOPO_RES; ix++) {
        const wx = this.topoCenterX - halfSpan + (ix + 0.5) * step
        const h = terrainHeight(wx, wz)
        const distRoad = Math.abs(wx - roadX)
        const distCreek = Math.abs(wx - creekX)

        // Topographic elevation bands + subtle contour lines.
        const elev = Math.max(0, Math.min(1, (h + 2) / 14))
        const contourDist = Math.abs(h * 0.45 - Math.round(h * 0.45))
        const contour = contourDist < 0.085 ? 1 - contourDist / 0.085 : 0

        // Canopy texture clusters outside the cleared trail & creek corridor.
        const canopyNoise =
          0.5 +
          0.5 *
            Math.sin(wx * 0.34 + wz * 0.27) *
            Math.cos(wx * 0.19 - wz * 0.39)
        const cleared = distRoad < 6.4 || distCreek < 4.0
        const canopy = cleared ? 0.15 : 0.4 + canopyNoise * 0.6

        let r = 13 + elev * 18 + canopy * 14 + contour * 18
        let g = 34 + elev * 26 + canopy * 34 + contour * 26
        let b = 22 + elev * 10 + canopy * 12 + contour * 14

        if (distCreek < 3.4) {
          const waterBlend = 1 - distCreek / 3.4
          r = r * (1 - waterBlend * 0.75) + 26 * waterBlend * 0.75
          g = g * (1 - waterBlend * 0.75) + 128 * waterBlend * 0.75
          b = b * (1 - waterBlend * 0.75) + 148 * waterBlend * 0.75
        }

        const idx = (iz * TOPO_RES + ix) * 4
        data[idx] = Math.min(255, Math.max(0, Math.round(r)))
        data[idx + 1] = Math.min(255, Math.max(0, Math.round(g)))
        data[idx + 2] = Math.min(255, Math.max(0, Math.round(b)))
        data[idx + 3] = 255
      }
    }
    ctx.putImageData(img, 0, 0)
  }

  private drawMinimap(state: ForestHudState) {
    const ctx = this.minimapCtx
    if (!ctx) return
    const size = this.minimap.width
    const half = size * 0.5
    const scale = (half - 16) / FOREST_MAP_RANGE
    const px = state.x ?? 0
    const pz = state.z ?? 0
    const heading = state.heading ?? 0

    ctx.clearRect(0, 0, size, size)
    ctx.save()
    ctx.beginPath()
    ctx.arc(half, half, half, 0, TAU)
    ctx.clip()

    const bg = ctx.createRadialGradient(half, half * 0.88, 12, half, half, half)
    bg.addColorStop(0, '#173827')
    bg.addColorStop(1, '#091a13')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, size, size)

    this.ensureTopoTile(px, pz)
    if (this.topoCanvas) {
      const tilePx = TOPO_SPAN * scale
      const tileX = half + (this.topoCenterX - TOPO_SPAN * 0.5 - px) * scale
      const tileY = half + (this.topoCenterZ - TOPO_SPAN * 0.5 - pz) * scale
      ctx.drawImage(this.topoCanvas, tileX, tileY, tilePx, tilePx)
    }

    // Winding forest creek along the left valley floor.
    const zMin = pz - FOREST_MAP_RANGE - 24
    const zMax = pz + FOREST_MAP_RANGE + 24
    ctx.strokeStyle = 'rgba(72, 198, 224, 0.72)'
    ctx.lineWidth = Math.max(2.6, 5.2 * scale)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    for (let wz = zMin; wz <= zMax; wz += 10) {
      const sx = half + (streamCenterX(wz) - px) * scale
      const sy = half + (wz - pz) * scale
      if (wz === zMin) ctx.moveTo(sx, sy)
      else ctx.lineTo(sx, sy)
    }
    ctx.stroke()

    // Winding packed-dirt road corridor.
    const roadWidth = Math.max(7, 9.8 * scale)
    ctx.strokeStyle = 'rgba(222, 188, 140, 0.55)'
    ctx.lineWidth = roadWidth + 2
    ctx.beginPath()
    for (let wz = zMin; wz <= zMax; wz += 10) {
      const rx = half + (trailCenterX(wz) - px) * scale
      const ry = half + (wz - pz) * scale
      if (wz === zMin) ctx.moveTo(rx, ry)
      else ctx.lineTo(rx, ry)
    }
    ctx.stroke()
    ctx.strokeStyle = 'rgba(156, 122, 80, 0.92)'
    ctx.lineWidth = roadWidth
    ctx.stroke()

    // Subtle radar rings & crosshairs.
    ctx.strokeStyle = 'rgba(164, 232, 186, 0.16)'
    ctx.lineWidth = 1.3
    for (const r of [0.35, 0.68, 0.96]) {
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

    // Active forest threats as red radar dots.
    const limit = half - 14
    for (const t of state.threatPoints ?? []) {
      let dx = (t.x - px) * scale
      let dz = (t.z - pz) * scale
      const dist = Math.hypot(dx, dz)
      const clamped = dist > limit
      if (clamped) {
        const s = limit / dist
        dx *= s
        dz *= s
      }
      const mx = half + dx
      const my = half + dz
      ctx.fillStyle = '#ff4a42'
      ctx.beginPath()
      ctx.arc(mx, my, clamped ? 4.4 : 5.8, 0, TAU)
      ctx.fill()
      ctx.strokeStyle = 'rgba(255, 74, 66, 0.36)'
      ctx.lineWidth = 4.5
      ctx.stroke()
    }

    // Player chevron at centre rotated by world heading.
    ctx.save()
    ctx.translate(half, half)
    ctx.rotate(heading)
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#07140d'
    ctx.lineWidth = 2.4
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

  update(state: ForestHudState) {
    if (state.paused !== undefined) this.syncPause(state.paused)
    this.time.textContent = formatForestTime(state.remaining)
    this.vehicle.textContent = state.vehicle

    // The bottom-right gauge is the single fuel readout on the forest HUD.
    const fuel = Math.max(0, Math.min(1, state.fuel ?? 1))
    const fuelPct = Math.round(fuel * 100)
    const fuelLabel = `Bahan bakar ${formatForestFuel(fuel)}`
    this.fuelGaugeFill.style.height = `${fuelPct}%`
    this.fuelGauge.dataset.low = String(fuel < 0.25)
    this.fuelGauge.setAttribute('aria-valuenow', String(fuelPct))
    this.fuelGauge.setAttribute('aria-valuetext', fuelLabel)
    this.fuelGauge.title = fuelLabel

    const percent = Math.max(0, Math.min(100, Math.round((1 - state.integrity) * 100)))
    this.integrity.textContent = `${percent}%`
    this.integrity.dataset.level = percent > 60 ? 'ok' : percent > 30 ? 'warn' : 'danger'
    this.integrityBar.style.width = `${percent}%`
    this.integrityBar.dataset.level = this.integrity.dataset.level

    this.threats.textContent = String(state.threats)
    this.kills.textContent = String(state.kills)
    const points = Math.max(0, Math.floor(state.points ?? 0))
    const airCost = Math.max(1, Math.floor(state.airSupportCost ?? forestAirSupportCost))
    this.syncAirSupport(Math.max(0, Math.floor(state.points ?? 0)), Boolean(state.airSupportActive), airCost)
    this.syncRepair(points, state.integrity, fuel)
    this.progress.textContent = formatForestProgress(state.remaining, state.totalSeconds ?? forestMissionSeconds)

    const kmh = Math.round((Number.isFinite(state.speed ?? 0) ? Math.abs(state.speed ?? 0) : 0) * 3.6)
    this.speedoValue.textContent = String(kmh)
    const maxKmh = Math.max(60, (state.maxSpeed ?? 38) * 3.6)
    const arc = Math.max(0, Math.min(75, (kmh / maxKmh) * 75))
    this.speedoArc.style.strokeDasharray = `${arc.toFixed(1)} 100`

    if (state.ammo) {
      this.ammo.textContent = formatForestAmmo(state.ammo)
      this.ammo.dataset.state = this.ammoState(state.ammo)
    } else {
      this.ammo.textContent = '—'
      this.ammo.dataset.state = ''
    }
    if (state.secondaryAmmo) {
      this.secondaryAmmo.hidden = false
      this.secondaryAmmo.textContent = `M240C ${formatForestAmmo(state.secondaryAmmo)}`
      this.secondaryAmmo.dataset.state = this.ammoState(state.secondaryAmmo)
    } else {
      this.secondaryAmmo.hidden = true
      this.secondaryAmmo.textContent = '—'
      this.secondaryAmmo.dataset.state = ''
    }
    if (state.missileAmmo) {
      this.missileAmmo.hidden = false
      this.missileAmmo.textContent = `TOW ${formatForestAmmo(state.missileAmmo)}`
      this.missileAmmo.dataset.state =
        state.missileAmmo.reloading > 0
          ? 'reload'
          : Math.ceil(state.missileAmmo.rounds) <= 0
            ? 'empty'
            : ''
    } else {
      this.missileAmmo.hidden = true
      this.missileAmmo.textContent = '—'
      this.missileAmmo.dataset.state = ''
    }
    this.weapons.hidden = !state.weapons
    if (state.selectedWeapon) this.setSelectedWeapon(state.selectedWeapon)

    this.drawMinimap(state)
  }

  showSummary(stats: ForestSummaryStats) {
    this.helpPanel.hidden = true
    this.helpButton.setAttribute('aria-expanded', 'false')
    const percent = Math.max(0, Math.min(100, Math.round((1 - stats.integrity) * 100)))
    const outcome = stats.survived ? 'success' : 'failed'
    this.summary.dataset.outcome = outcome
    this.comicBurst.hidden = !stats.survived
    this.summaryTitle.textContent = stats.survived
      ? 'Selamat! Bantuan telah tiba'
      : 'Kendaraan tidak dapat melanjutkan'
    this.summaryText.textContent = stats.survived
      ? `Kendaraan ${stats.vehicle} bertahan ${formatForestTime(stats.seconds)} di hutan. A-10 Warthog datang tepat waktu dan dalam satu atau beberapa lintasan serang mengebom serta menembaki semua ancaman yang tersisa. Anda memenangkan misi ini!`
      : `Kendaraan ${stats.vehicle} hancur setelah diserang ancaman hutan. Coba gunakan kendaraan tempur atau jaga jarak dari gerombolan.`
    this.summaryTime.textContent = formatForestTime(stats.seconds)
    this.summaryIntegrity.textContent = `${percent}%`
    this.summaryVehicle.textContent = stats.vehicle
    this.summaryKills.textContent = String(stats.kills)
    this.summaryVerdict.textContent = stats.survived
      ? stats.kills > 0
        ? 'Selamat! Hutan aman untuk rombongan berikutnya. Ancaman yang berhasil dihentikan tercatat pada ringkasan ini.'
        : 'Selamat! Eksplorasi berhasil tanpa bergantung pada senjata. Coba kendaraan tempur untuk menghadapi ancaman hutan.'
      : 'Pilih Humvee, Lynx KF41, atau M2 Bradley untuk menghadapi ancaman dengan senjata, atau gunakan F-150 untuk menjauh lebih cepat.'
    this.summary.hidden = false
    this.restartButton.focus({ preventScroll: true })
  }

  closeSummary() {
    this.summary.hidden = true
    this.summary.dataset.outcome = ''
    this.comicBurst.hidden = true
  }
}
