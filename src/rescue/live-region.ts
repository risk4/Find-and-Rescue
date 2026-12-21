export interface AnnouncementRegion {
  textContent: string | null
}

type Schedule = (callback: () => void, delay: number) => number

type RegionState = {
  queue: string[]
  active: boolean
  showTimer?: number
  holdTimer?: number
}

/**
 * Serializes announcements for each live region. A later message is queued
 * instead of replacing a pending warning before a screen reader can announce
 * it. Separate regions advance independently.
 */
export class LiveAnnouncer {
  private readonly states = new WeakMap<AnnouncementRegion, RegionState>()
  private readonly schedule: Schedule
  private readonly delay: number
  private readonly hold: number

  constructor(
    schedule: Schedule = (callback, delay) => window.setTimeout(callback, delay),
    delay = 30,
    hold = 500,
  ) {
    this.schedule = schedule
    this.delay = delay
    this.hold = hold
  }

  announce(region: AnnouncementRegion, text: string) {
    let state = this.states.get(region)
    if (!state) {
      state = { queue: [], active: false }
      this.states.set(region, state)
    }
    state.queue.push(text)
    if (!state.active) this.presentNext(region, state)
  }

  private presentNext(region: AnnouncementRegion, state: RegionState) {
    state.active = true
    // Clearing first makes repeated warnings announce again instead of being
    // treated as an unchanged live-region message.
    region.textContent = ''
    state.showTimer = this.schedule(() => {
      state.showTimer = undefined
      const text = state.queue.shift()
      if (text === undefined) {
        state.active = false
        return
      }
      region.textContent = text
      state.holdTimer = this.schedule(() => {
        state.holdTimer = undefined
        region.textContent = ''
        state.active = false
        if (state.queue.length) this.presentNext(region, state)
      }, this.hold)
    }, this.delay)
  }
}
