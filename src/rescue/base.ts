import { clamp } from '../simulation/math.ts'
import { homeRadius } from './rescue.ts'

export interface HomePose {
  kind: 'boat' | 'helicopter'
  x: number
  z: number
  heading: number
  speed: number // m/s along the heading
  altitude?: number // metres above the sea, helicopter only
}

export interface HomeCommand {
  thrust: number
  turn: number
  climb: number
}

/** Cruise height the helicopter holds on the way back, and over the base. */
export const homeAltitude = { cruise: 30, hover: 14 }

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

// An autopilot for the trip back to base: turn towards it, slow down as it gets
// close, and stop (boat) or hover (helicopter) once inside the arrival circle.
export function steerHome(pose: HomePose, base: { x: number; z: number }): HomeCommand {
  const dx = base.x - pose.x
  const dz = base.z - pose.z
  const distance = Math.hypot(dx, dz)
  const error = wrap(Math.atan2(dx, -dz) - pose.heading)
  const arrived = distance < homeRadius[pose.kind]
  const speed = Math.abs(pose.speed)

  let climb = 0
  if (pose.kind === 'helicopter') {
    const goal = arrived || distance < 160 ? homeAltitude.hover : homeAltitude.cruise
    climb = clamp(((goal - (pose.altitude ?? goal)) * 0.25), -0.6, 0.6)
  }
  if (arrived) {
    // Brake with reverse thrust until nearly still. The boat only stops by
    // itself once it has left cruise control, so never command a plain zero
    // while it is still moving fast.
    return { thrust: speed > 1.5 ? (pose.speed > 0 ? -0.4 : 0.2) : 0, turn: 0, climb }
  }
  // Slow down for the final approach and when pointed the wrong way.
  const align = Math.abs(error) < 1.2 ? Math.max(0.25, Math.cos(error)) : 0.2
  const approach = clamp(distance / (pose.kind === 'boat' ? 260 : 520), 0.16, 0.75)
  return { thrust: approach * align, turn: clamp(error * 1.8, -1, 1), climb }
}
