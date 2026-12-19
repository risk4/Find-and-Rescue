import type { Helicopter } from './helicopter.ts'
import type { Vessel } from './vessel.ts'

export type CraftKind = 'boat' | 'helicopter'
// Everything that follows the player. Both craft share the fields read by the
// camera, spray, audio and weather systems.
export type Craft = Vessel | Helicopter
