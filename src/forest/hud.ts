export interface ForestHudState {
  remaining: number
  vehicle: string
  integrity: number
  threats: number
  kills: number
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
}

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

export function formatForestTime(seconds: number) {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`
}

const forestHelpHtml = [
  '<p>Bertahanlah selama 2 menit di hutan. Gerombolan serigala, beruang, harimau Siberia, zombie, dan raksasa rimba mengejar kendaraan Anda dan menyerang dari jarak dekat. Kendaraan tempur dapat menembak mereka; Ford F-150 tidak bersenjata sehingga harus mengandalkan kecepatan dan jarak.</p>',
  '<h3>Kendali</h3>',
  '<ul>',
  '<li><b>W / S</b> Percepat / rem · <b>A / D</b> Kemudi</li>',
  '<li><b>Q</b> Tembak senjata kendaraan tempur (tahan)</li>',
  '<li><b>V</b> Tembak otomatis untuk ancaman hutan di depan</li>',
  '<li><b>R</b> Reset kamera · <b>H</b> Bantuan · <b>Spasi</b> Jeda</li>',
  '<li><b>M</b> Suara · <b>F</b> Layar penuh</li>',
  '</ul>',
  '<h3>Kendaraan &amp; cuaca hutan</h3>',
  '<ul>',
  '<li><b>Ford F-150</b> cepat tetapi tak bersenjata · <b>Humvee</b>, <b>BMP-3</b>, <b>Lynx KF41</b>, dan <b>M2 Bradley</b> bersenjata.</li>',
  '<li><b>Cerah</b>, <b>Gelap berawan</b>, <b>Kabut</b>, dan <b>Bersalju</b> bisa diganti kapan saja lewat tombol Setelan.</li>',
  '<li>Jika integritas kendaraan habis, eksplorasi berakhir. Asap muncul saat kendaraan mulai rusak parah.</li>',
  '</ul>',
].join('')

/** Compact forest HUD and the end-of-survival summary. */
export class ForestHud {
  private readonly root = el('forest-hud')
  private readonly time = el('forest-time')
  private readonly vehicle = el('forest-vehicle')
  private readonly integrity = el('forest-integrity')
  private readonly threats = el('forest-threats')
  private readonly kills = el('forest-kills')
  private readonly summary = el('forest-summary')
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

  constructor(actions: ForestHudActions) {
    this.actions = actions
    this.restartButton.addEventListener('click', () => {
      this.closeSummary()
      this.actions.restart()
    })
    this.helpButton.addEventListener('click', () => this.toggleHelp())
    this.helpButton.addEventListener('keydown', (event) => {
      if (event.code === 'Space') event.stopPropagation()
    })
    this.helpClose.addEventListener('click', () => this.toggleHelp(false))
    this.helpClose.addEventListener('keydown', (event) => {
      if (event.code === 'Space') event.stopPropagation()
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

  private toggleHelp(open = this.helpPanel.hidden) {
    if (open) {
      if (this.helpPanel.hidden) {
        const active = document.activeElement
        this.helpOpener = active instanceof HTMLElement && active !== document.body ? active : null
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
    else this.helpButton.focus({ preventScroll: true })
  }

  show() {
    this.root.hidden = false
    this.helpButton.hidden = false
  }

  reset() {
    this.summary.hidden = true
    this.summary.dataset.outcome = ''
    this.helpPanel.hidden = true
    this.helpButton.setAttribute('aria-expanded', 'false')
    this.helpOpener = null
  }

  update(state: ForestHudState) {
    this.time.textContent = formatForestTime(state.remaining)
    this.vehicle.textContent = state.vehicle
    const percent = Math.max(0, Math.min(100, Math.round((1 - state.integrity) * 100)))
    this.integrity.textContent = `${percent}%`
    this.integrity.dataset.level = percent > 60 ? 'ok' : percent > 30 ? 'warn' : 'danger'
    this.threats.textContent = String(state.threats)
    this.kills.textContent = String(state.kills)
  }

  showSummary(stats: ForestSummaryStats) {
    this.helpPanel.hidden = true
    this.helpButton.setAttribute('aria-expanded', 'false')
    const percent = Math.max(0, Math.min(100, Math.round((1 - stats.integrity) * 100)))
    const outcome = stats.survived ? 'success' : 'failed'
    this.summary.dataset.outcome = outcome
    this.summaryTitle.textContent = stats.survived
      ? 'Bertahan sampai bantuan tiba'
      : 'Kendaraan tidak dapat melanjutkan'
    this.summaryText.textContent = stats.survived
      ? `Kendaraan ${stats.vehicle} bertahan ${formatForestTime(stats.seconds)} di hutan dan bantuan penyelamat sudah tiba.`
      : `Kendaraan ${stats.vehicle} hancur setelah diserang ancaman hutan. Coba gunakan kendaraan tempur atau jaga jarak dari gerombolan.`
    this.summaryTime.textContent = formatForestTime(stats.seconds)
    this.summaryIntegrity.textContent = `${percent}%`
    this.summaryVehicle.textContent = stats.vehicle
    this.summaryKills.textContent = String(stats.kills)
    this.summaryVerdict.textContent = stats.survived
      ? stats.kills > 0
        ? 'Hutan aman untuk rombongan berikutnya. Ancaman yang berhasil dihentikan tercatat pada ringkasan ini.'
        : 'Eksplorasi berhasil tanpa bergantung pada senjata. Coba kendaraan tempur untuk menghadapi ancaman hutan.'
      : 'Pilih Humvee, BMP-3, Lynx KF41, atau M2 Bradley untuk menghadapi ancaman dengan senjata, atau gunakan F-150 untuk menjauh lebih cepat.'
    this.summary.hidden = false
    this.restartButton.focus({ preventScroll: true })
  }

  closeSummary() {
    this.summary.hidden = true
    this.summary.dataset.outcome = ''
  }
}
