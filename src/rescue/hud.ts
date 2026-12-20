import type { CraftKind } from '../simulation/craft.ts'
import { LiveAnnouncer } from './live-region.ts'
import { KNOTS, total, type Event, type Hint, type Rescue } from './rescue.ts'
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

const help: Record<CraftKind, string[]> = {
  boat: [
    '<b>W / S</b> Percepat atau perlambat · <b>A / D</b> Belok',
    'Dekati korban dengan <b>pelan</b> (di bawah ±17 kn) sampai jaraknya kurang dari 16 m.',
    'Model tempur <b>RB-S III</b>: tahan <b>Q</b> atau tombol <b>Tembak</b> untuk menembak senapan mesin ke arah haluan. Tembak otomatis (tombol <b>V</b> atau Setelan) membidik hiu, pterosaurus, dan spinosaurus yang mengancam; menahan Q tetap menembak manual.',
    '<b>Hiu</b> mengitari korban, <b>Pterosaurus</b> menukik ke korban atau kendaraan, <b>Spinosaurus</b> menyerang korban atau perahu, dan <b>Belut raksasa</b> menyerang kendaraan saja. Ancaman bisa bertambah jika misi berlarut; mode kesulitan dapat diubah lewat Setelan. Tembak dari model tempur atau dekati korban agar hiu mundur.',
  ],
  helicopter: [
    '<b>W / S</b> Maju atau mundur · <b>A / D</b> Belok · <b>Shift</b> Naik · <b>C</b> Turun',
    'Melayang di atas korban, tekan <b>G</b> untuk menurunkan keranjang ke air dan tahan sampai korban masuk keranjang; derek naik sendiri setelah korban terambil.',
    'Model tempur <b>MH-60R/CG</b>, <b>Apache</b>, dan <b>Ka-52</b>: tahan <b>Q</b> atau tombol <b>Tembak</b> untuk menembak senapan mesin ke arah haluan. Tembak otomatis (tombol <b>V</b> atau Setelan) membidik hiu, pterosaurus, dan spinosaurus yang mengancam; menahan Q tetap menembak manual.',
    '<b>Hiu</b> mengitari korban, <b>Pterosaurus</b> menukik ke korban atau helikopter, <b>Spinosaurus</b> menyerang korban atau perahu, dan <b>Belut raksasa</b> menyerang kendaraan saja. Ancaman bertambah jika misi berlarut; pilih tingkat kesulitan di Setelan. Tembak dari model tempur atau dekati korban agar hiu mundur.',
  ],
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
}

export interface HudActions {
  /** Called after the summary dialog closes without restarting. */
  resume?: () => void
  /** Called when the player asks to start a fresh mission. */
  restart?: () => void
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
  private readonly saved = el('hud-saved')
  private readonly threat = el('hud-threat')
  private readonly threatValue = el('hud-threat-value')
  private readonly speed = el('hud-speed')
  private readonly pace = el('hud-pace')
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
  private readonly summaryResume = el<HTMLButtonElement>('summary-resume')
  private readonly summaryRestart = el<HTMLButtonElement>('summary-restart')
  private readonly actions: HudActions
  private readonly live = new LiveAnnouncer()
  private tipTimer = 0
  private helpOpener: HTMLElement | null = null
  private summaryOpener: HTMLElement | null = null
  private summaryVisible = false
  private craft: CraftKind = 'boat'
  private armed = false
  private lastText = ''

  constructor(actions: HudActions = {}) {
    this.actions = actions
    this.helpButton.addEventListener('click', () => this.toggleHelp())
    this.helpButton.addEventListener('keydown', (e) => {
      // Let Space activate the focused help button instead of pausing the game.
      if (e.code === 'Space') e.stopPropagation()
    })
    this.helpClose.addEventListener('click', () => this.toggleHelp(false))
    this.helpClose.addEventListener('keydown', (e) => {
      // Let Space activate the focused close button instead of pausing the game.
      if (e.code === 'Space') e.stopPropagation()
    })
    window.addEventListener('storm-help', () => this.toggleHelp())
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape') return
      if (this.summaryVisible) {
        e.preventDefault()
        this.closeSummary()
        this.actions.resume?.()
        return
      }
      if (!this.panel.hidden) this.toggleHelp(false)
    })
    this.summaryResume.addEventListener('click', () => {
      this.closeSummary()
      this.actions.resume?.()
    })
    this.summaryRestart.addEventListener('click', () => {
      this.closeSummary(false)
      this.actions.restart?.()
    })
    this.summary.addEventListener('keydown', (e) => {
      // Keep keyboard focus inside the modal dialog.
      if (e.code === 'Tab') {
        const first = this.summaryResume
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
    el('help-craft').innerHTML = help[this.craft].map((l) => '<li>' + l + '</li>').join('')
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
    const title =
      stats.lost === 0
        ? 'Semua korban selamat'
        : stats.saved === 0
          ? 'Misi belum berhasil'
          : 'Misi selesai'
    const outcome = stats.lost === 0 ? 'success' : stats.saved === 0 ? 'failed' : 'mixed'
    this.summary.dataset.outcome = outcome
    this.summaryTitle.textContent = title
    this.summaryText.textContent =
      `Kendaraan sudah kembali ke pangkalan. ${stats.saved} dari ${total} korban berhasil diselamatkan dan ${stats.lost} korban hilang.`
    this.summarySaved.textContent = `${stats.saved}/${total}`
    this.summaryLost.textContent = String(stats.lost)
    this.summaryTime.textContent = formatMissionTime(stats.seconds)
    this.summaryKills.textContent = String(stats.kills)
    this.summaryVerdict.textContent =
      stats.lost === 0
        ? 'Semua korban aman. Laut kembali tenang untuk misi berikutnya.'
        : stats.saved === 0
          ? 'Tidak ada korban yang berhasil diselamatkan. Coba lagi dan tembak ancaman lebih awal.'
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
      `${title}. ${this.summaryText.textContent} Waktu misi ${formatMissionTime(stats.seconds)}. Tekan Main lagi untuk memulai misi baru.`,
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
          'Pterosaurus mencengkeram satu korban. Tembak pterosaurus berikutnya lebih awal dari model tempur.',
          8000,
          true,
        )
      else
        this.say(
          'warn',
          'Pterosaurus menyerang kendaraan!',
          `Pterosaurus menyerang ${where} Anda. Tembak atau segera menjauh.`,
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
          'Spinosaurus mencapai satu korban. Tembak spinosaurus berikutnya lebih awal dari model tempur.',
          8000,
          true,
        )
      else
        this.say(
          'warn',
          'Spinosaurus menabrak perahu!',
          'Kecepatan perahu berkurang. Tembak spinosaurus dari model tempur atau jauhi jalurnya.',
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
      this.say('warn', `${name} mendekati kendaraan!`, this.armed && this.auto
        ? 'Senapan membidik otomatis. Torpedo juga akan menyerang; segera menjauh dari jalurnya.'
        : 'Ancaman ini hanya menyerang kendaraan. Menjauh atau gunakan model tempur untuk menembaknya.', 8000, true)
    } else if (e.type === 'attack') {
      this.say('warn', `${name} menyerang kendaraan!`, 'Kendaraan mengalami kerusakan. Menjauh atau balas dengan senapan dan torpedo.', 7000, true)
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

  update(
    rescue: Rescue | null,
    speed: number,
    craft: CraftKind,
    label: string,
    counts: ThreatCounts | number = 0,
  ) {
    const knots = Math.abs(speed) * KNOTS
    this.speed.textContent = Math.round(knots) + ' kn'
    this.pace.textContent = label
    this.pace.dataset.level = label
    if (craft !== this.craft) this.setCraft(craft)
    if (!rescue) return
    this.saved.textContent = `${rescue.saved}/${total}`
    const sharkCount = typeof counts === 'number' ? counts : counts.sharks
    const pterosaurCount = typeof counts === 'number' ? 0 : counts.pterosaurs
    const spinosaurusCount = typeof counts === 'number' ? 0 : counts.spinosaurus
    const eelCount = typeof counts === 'number' ? 0 : counts.eels ?? 0
    const activeThreats = sharkCount + pterosaurCount + spinosaurusCount + eelCount
    const threats = activeThreats + rescue.lost
    this.threat.hidden = threats === 0
    const labels: string[] = []
    if (sharkCount) labels.push(`${sharkCount} hiu`)
    if (pterosaurCount) labels.push(`${pterosaurCount} pterosaurus`)
    if (spinosaurusCount) labels.push(`${spinosaurusCount} spinosaurus`)
    if (eelCount) labels.push(`${eelCount} belut raksasa`)
    const threatText = labels.length ? labels.join(' · ') : '0 hiu'
    this.threatValue.textContent = rescue.lost
      ? `${threatText} · ${rescue.lost} hilang`
      : threatText
    // Once the survivors are all dealt with, the compass leads back to base.
    const text = rescue.home ? 'TIBA' : format(rescue.distance)
    if (text !== this.lastText) {
      this.distance.textContent = text
      this.lastText = text
    }
    this.targetLabel.textContent = rescue.complete ? 'Pangkalan' : 'Korban terdekat'
    this.arrow.style.transform = `rotate(${rescue.home ? 0 : rescue.bearing}rad)`
    this.arrow.dataset.done = String(rescue.complete)
  }
}
