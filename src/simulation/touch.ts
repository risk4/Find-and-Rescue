import type { Chase } from './camera.ts'
import { clamp } from './math.ts'
import type { Helm } from './vessel.ts'

// A finger on one control must never take over the other control or the camera.
function drag(
  element: HTMLElement,
  move: (e: PointerEvent, bounds: DOMRect) => void,
  release?: () => void,
) {
  let pointer: number | null = null
  let bounds: DOMRect
  const reset = () => {
    pointer = null
    element.classList.remove('live')
    release?.()
  }
  element.addEventListener('pointerdown', (e) => {
    if (pointer !== null || e.button !== 0) return
    pointer = e.pointerId
    element.setPointerCapture(pointer)
    bounds = element.getBoundingClientRect()
    element.classList.add('live')
    move(e, bounds)
  })
  element.addEventListener('pointermove', (e) => {
    if (e.pointerId === pointer) move(e, bounds)
  })
  const end = (e: PointerEvent) => {
    if (e.pointerId === pointer) reset()
  }
  element.addEventListener('pointerup', end)
  element.addEventListener('pointercancel', end)
  element.addEventListener('lostpointercapture', end)
  return reset
}

export function touchControls(
  camera: Chase,
  unlock: () => void,
  wake: () => void,
  winch: () => void,
) {
  const panel = document.getElementById('touch')!
  const stick = document.getElementById('stick')!
  const track = document.getElementById('slider')!
  const [closer, farther] = panel.querySelectorAll<HTMLButtonElement>('#zoom button')
  const lift = document.getElementById('lift')!
  const fireButton = document.getElementById('fire') as HTMLButtonElement
  const helm: Helm = { turn: 0, thrust: 0, climb: 0 }
  let firing = false

  const resetStick = drag(
    stick,
    (e, box) => {
      const x = e.clientX - box.left - box.width / 2
      const y = e.clientY - box.top - box.height / 2
      const length = Math.hypot(x, y)
      const radius = box.width * 0.35
      const scale = Math.min(1, radius / Math.max(1, length))
      stick.style.setProperty('--x', x * scale + 'px')
      stick.style.setProperty('--y', y * scale + 'px')
      // Allow a thumb to rest at the centre without switching off cruise.
      const power = clamp((length - 5) / (radius - 5), 0, 1) / Math.max(1, length)
      helm.turn = x * power
      helm.thrust = -y * power
    },
    () => {
      helm.turn = helm.thrust = 0
      stick.style.removeProperty('--x')
      stick.style.removeProperty('--y')
    },
  )

  for (let i = 0; i <= 24; i++) track.append(document.createElement('i'))
  const sync = () => {
    const percent = Math.round(camera.zoomRatio * 1000) / 10
    track.style.setProperty('--zoom', percent + '%')
    track.setAttribute('aria-valuenow', String(percent))
  }
  const setZoom = (ratio: number) => {
    camera.zoomRatio = ratio
    sync()
    wake()
  }
  const resetZoom = drag(track, (e, box) => {
    setZoom((box.bottom - e.clientY) / box.height)
  })
  closer.addEventListener('click', () => setZoom(camera.zoomRatio + 0.1))
  farther.addEventListener('click', () => setZoom(camera.zoomRatio - 0.1))
  panel.addEventListener('pointerdown', unlock)
  panel.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && e.target !== track) e.stopPropagation()
    if (e.target !== track) return
    const step: Record<string, number> = {
      ArrowUp: 0.05,
      ArrowRight: 0.05,
      ArrowDown: -0.05,
      ArrowLeft: -0.05,
      Home: -1,
      End: 1,
    }
    if (!Object.hasOwn(step, e.key)) return
    e.preventDefault()
    e.stopPropagation()
    setZoom(camera.zoomRatio + step[e.key])
  })
  // Hold to climb or descend; the helicopter's winch is a plain button.
  const [up, down, reel] = lift.querySelectorAll<HTMLButtonElement>('button')
  const hold = (button: HTMLButtonElement, value: number) => {
    const stop = () => {
      helm.climb = 0
      button.classList.remove('live')
    }
    button.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      button.setPointerCapture(e.pointerId)
      button.classList.add('live')
      helm.climb = value
      unlock()
      wake()
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      button.addEventListener(type, stop)
    return stop
  }
  const stopUp = hold(up, 1)
  const stopDown = hold(down, -1)
  reel.addEventListener('click', () => {
    winch()
    wake()
  })
  const stopFire = () => {
    firing = false
    fireButton.classList.remove('live')
  }
  fireButton.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || fireButton.hidden) return
    e.preventDefault()
    fireButton.setPointerCapture(e.pointerId)
    firing = true
    fireButton.classList.add('live')
    unlock()
    wake()
  })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    fireButton.addEventListener(type, stopFire)
  const clear = () => {
    resetStick()
    resetZoom()
    stopUp()
    stopDown()
    stopFire()
  }
  window.addEventListener('resize', clear)
  sync()
  panel.hidden = false
  return {
    helm,
    clear,
    sync,
    get firing() {
      return firing
    },
    setLift(on: boolean) {
      lift.hidden = !on
    },
    setArmed(on: boolean) {
      fireButton.hidden = !on
      if (!on) stopFire()
    },
  }
}
