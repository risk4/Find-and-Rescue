import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const controls = readFileSync(new URL('../src/simulation/controls.ts', import.meta.url), 'utf8')
const forestHud = readFileSync(new URL('../src/forest/hud.ts', import.meta.url), 'utf8')
const shell = readFileSync(new URL('../index.html', import.meta.url), 'utf8')

test('Opening the settings drawer pauses and closing it resumes without clearing a manual pause', () => {
  assert.match(controls, /private settingsOpen = false/)
  assert.match(
    controls,
    /get paused\(\)\s*\{\s*return this\.stopped \|\| this\.hidden \|\| this\.suspended \|\| this\.settingsOpen\s*\}/,
  )
  const show = controls.match(/const showSettings = \(open: boolean\) => \{[\s\S]*?\n    \}/)?.[0] ?? ''
  assert.ok(show, 'settings drawer toggles through showSettings')
  assert.match(show, /if \(open === !panel\.hidden\) return/, 'toggling to the current state is a no-op')
  assert.match(show, /panel\.hidden = !open/)
  assert.match(show, /button\.setAttribute\('aria-expanded', String\(open\)\)/)
  assert.match(show, /this\.settingsOpen = open/)
  assert.match(show, /this\.clearInput\(\)/, 'held throttle and trigger are released while paused')
  assert.match(show, /this\.sound\.pause\(this\.paused\)/, 'engine and ambience audio pause with the drawer')
  assert.doesNotMatch(show, /this\.stopped\s*=/, 'the manual Space pause is a separate state')
  assert.match(show, /notify\(pauseNotice, 0\)/)
  assert.match(
    show,
    /if \(this\.stopped\) notify\('Jeda · Tekan Spasi untuk lanjut', 0\)/,
    'closing restores a manual pause notice',
  )
  // Every way of opening or closing the drawer goes through the same pause-aware toggle.
  assert.match(controls, /button\.addEventListener\('click', \(\) => \{\s*showSettings\(panel\.hidden\)/)
  assert.match(controls, /if \(this\.settingsOpen\) \{\s*if \(event\.code === 'Escape'\) \{\s*showSettings\(false\)/)
  assert.match(controls, /!panel\.hidden && !settings\.contains\(event\.target as Node\)\) showSettings\(false\)/)
})

test('Forest auto-fire copy describes the full-circle turret', () => {
  assert.match(controls, /membidik ancaman hutan dari segala arah/)
  assert.match(forestHud, /ancaman hutan dari segala arah/)
  assert.match(shell, /membidik dan menembak ancaman dari segala arah secara otomatis/)
})

test('Forest auto-fire slews the turret ring at the target so overhead flyers stay engageable', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
  assert.match(
    main,
    /landVehicle\.traverseTurretToward\(\s*pick\.fire\.targetX,\s*pick\.fire\.targetZ,\s*dt,?\s*\)/,
    'the auto-fire loop aims the ring at the target itself, not at the muzzle-relative bearing',
  )
  assert.ok(forestHud.includes('rhamphorhynchus yang terbang atau menukik di atas kendaraan tetap bisa ditembak'))
})

test('Controls expose togglePause and resetCamera for the sea HUD toolbar', () => {
  assert.match(controls, /togglePause\(\)/)
  assert.match(controls, /resetCamera\(\)/)
  assert.match(controls, /toggleCamera\(\)/)
  assert.match(controls, /case 'KeyP':/)
  assert.match(controls, /case 'Space':\s*this\.togglePause\(\)/)
})

test('Camera toolbar buttons advertise the POV toggle shortcut', () => {
  assert.match(shell, /id="hud-action-camera"[^>]*aria-pressed="false"[^>]*aria-keyshortcuts="P"/)
  assert.match(shell, /id="forest-action-camera"[^>]*aria-pressed="false"[^>]*aria-keyshortcuts="P"/)
})

test('Game canvas receives mouse drags during play but stays click-through on the landing page', () => {
  assert.match(shell, /body:not\(\.landing-active\) #game \{\s*pointer-events: auto;/)
  assert.match(shell, /body\.landing-active #hud,/)
})

test('Bradley weapon shortcuts dispatch a forest weapon selection without touching sea controls', () => {
  // 1 / 2 / 3 select M242, M240C and TOW in the forest; X cycles available weapons.
  for (const code of ['Digit1', 'Digit2', 'Digit3', 'KeyX']) {
    assert.ok(controls.includes(`'${code}'`), `${code} is handled by the keyboard`)
  }
  assert.match(
    controls,
    /case 'Digit1':\s*case 'Digit2':\s*case 'Digit3':\s*case 'Digit4':\s*\{[\s\S]*?if \(!this\.forestMode\) break[\s\S]*?key === 'Digit1'[\s\S]*?'primary'[\s\S]*?'secondary'[\s\S]*?'tow'[\s\S]*?'all'[\s\S]*?storm-forest-weapon[\s\S]*?detail: weapon/,
  )
  assert.match(
    controls,
    /case 'KeyX':\s*if \(!this\.forestMode\) break[\s\S]*?storm-forest-weapon[\s\S]*?detail: 'cycle'/,
  )
  // Existing manual and automatic trigger shortcuts remain wired through the controls.
  assert.match(controls, /this\.keys\.has\('KeyQ'\)/)
  assert.match(controls, /case 'KeyV':/)
})

test('HUD weapon selector buttons and main loop drive the Bradley loadout', () => {
  for (const [id, weapon, key] of [
    ['forest-weapon-primary', 'primary', '1'],
    ['forest-weapon-secondary', 'secondary', '2'],
    ['forest-weapon-tow', 'tow', '3'],
    ['forest-weapon-all', 'all', '4'],
  ]) {
    assert.match(shell, new RegExp(`id="${id}"[^>]*aria-pressed="(?:true|false)"`), `${id} exists as a toggle button`)
    assert.match(shell, new RegExp(`id="${id}"[^>]*aria-keyshortcuts="${key}"`), `${id} advertises its number key`)
    assert.match(forestHud, new RegExp(`weapon${weapon[0].toUpperCase()}${weapon.slice(1)}\\.addEventListener\\('click'[\\s\\S]*?selectWeapon\\?\\.\\('${weapon}'\\)`))
  }
  assert.match(shell, /id="forest-weapons"[^>]*aria-label="Pilih senjata M2 Bradley"/)
  assert.match(forestHud, /secondaryAmmo/)
  assert.match(forestHud, /missileAmmo/)
  assert.match(forestHud, /selectedWeapon/)
  assert.match(forestHud, /this\.weaponTow,\s*this\.weaponAll,\s*\]\)\s*\{\s*button\.addEventListener\('keydown'[\s\S]*?event\.code === 'Space'[\s\S]*?stopPropagation/)

  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
  assert.match(main, /window\.addEventListener\('storm-forest-weapon'/)
  assert.match(main, /function selectForestWeapon\(request: ForestWeaponId \| 'cycle'\)/)
  assert.match(main, /forestSecondaryGun = landVehicle\?\.secondaryGun \? new Gun\(landVehicle\.secondaryGun\) : null/)
  assert.match(main, /new TowMissileView\(\)/)
  assert.match(main, /towView\?\.launch\(/)
  assert.match(main, /scene\.add\(towView\.group, towView\.trailGroup\)/)
  assert.match(main, /towView\?\.update\(forestTowMissiles, dt\)/)
  assert.match(main, /towView\?\.impact\(impact\.x, impact\.y, impact\.z, canopies, groundY\)/)
  assert.match(main, /stepTowMissiles\(/)
  assert.match(main, /landVehicle\.fireTow\(/)
  assert.match(main, /landVehicle\.updateSecondaryWeapons\(dt\)/)
  assert.match(main, /selectWeapon: \(weapon\) => \{\s*selectForestWeapon\(weapon\)/)
  // Each single weapon fires on its own, while option 4 fires all three together.
  assert.match(main, /const forestWeaponOrder: ForestWeaponId\[\] = \['primary', 'secondary', 'tow', 'all'\]/)
  assert.match(main, /const allWeapons = selectedWeapon === 'all'/)
  assert.match(main, /selectedWeapon === 'primary' \|\| allWeapons\s*\?\s*forestGun\?\.spec \?\? forestSecondaryGun\?\.spec \?\? towSpec/)
  assert.match(main, /selectedWeapon === 'secondary'\s*\?\s*forestSecondaryGun\?\.spec/)
  assert.match(main, /const canManualPrimary = manualFire && \(selectedWeapon === 'primary' \|\| allWeapons\)/)
  assert.match(main, /const canManualSecondary = manualFire && \(selectedWeapon === 'secondary' \|\| allWeapons\)/)
  assert.match(main, /const canManualTow = manualFire && \(selectedWeapon === 'tow' \|\| allWeapons\)/)
  assert.match(main, /if \(allWeapons\) \{\s*if \(forestGun\)[\s\S]*?if \(forestSecondaryGun\)[\s\S]*?if \(towSpec\)[\s\S]*?launchForestTow\(lock\)/)
  assert.match(main, /selectedWeapon === 'primary' && forestGun/)
  assert.match(main, /selectedWeapon === 'secondary' && forestSecondaryGun/)
  assert.match(main, /selectedWeapon === 'tow' && towSpec/)
  assert.match(main, /\/\/ Combined fire only makes sense on a vehicle with at least two weapons\./)
  // Automatic fire conserves TOW missiles for high-value threats only, while
  // manual TOW fire still follows the player's aim and target choice.
  assert.match(main, /isHighValueForestThreat,/)
  assert.match(main, /const autoTowOnly = selectedWeapon === 'tow'/)
  assert.match(
    main,
    /const autoThreats = autoTowOnly\s*\?\s*forestThreats!\.list\.filter\(\(threat\) => isHighValueForestThreat\(threat\.kind\)\)\s*:\s*forestThreats!\.list/,
  )
  assert.match(main, /const autoTowTargets = targets\.filter\(\(target\) => isHighValueForestThreat\(target\.kind\)\)/)
  assert.equal(
    (main.match(/nearestTowTarget\(pick\.fire\.dir, towSpec\.range, autoTowTargets\)/g) ?? []).length,
    2,
    'both automatic TOW-only and combined fire lock only high-value targets',
  )
  assert.match(main, /launchForestTow\(nearestTowTarget\(dir, towSpec\.range, targets\), dir\)/, 'manual TOW fire is not restricted')
  assert.doesNotMatch(main, /selectedWeapon === 'tow' \|\| heavy/)
  assert.ok(forestHud.includes('Tembak otomatis senjata terpilih'))
  assert.ok(forestHud.includes('Saat otomatis, TOW hanya ditembakkan ke raksasa rimba, monster rimba, beruang, harimau, tank T-90M3, atau Merkava Mark IV'))
})

test('Forest damage paths tag TOW warheads and tracer rounds so vehicle armour applies', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
  // Scripted hits and slow-arms paths carry their weapon family into the simulation.
  assert.match(main, /forestThreats\.hit\(id, damage, weapon\)/)
  assert.match(main, /forestThreats\.hit\(target\.id, damage, round\)/)
  assert.match(main, /hit: \(target, x, y, z, _vx, _vy, _vz, _width, damage, round\)/)
  assert.match(
    main,
    /applyForestThreatHit\(\s*impact\.targetId,\s*impact\.damage,\s*impact\.x,\s*impact\.y,\s*impact\.z,\s*'tow',?\s*\)/,
    'a direct TOW hit resolves with the TOW armour multiplier',
  )
  assert.match(main, /forestThreats\.ram\(threat\.id, damage\)/)
  // Ramming a tank hurts the player's own vehicle instead of the tank.
  assert.match(main, /hurtForestVehicle\(crush\)/)
  assert.match(main, /Menabrak baja tank/)
  // Armour explanation appears the first time a weapon fails against a tank.
  assert.match(main, /function showArmorHint\(\)/)
  assert.match(main, /if \(deflected \|\| event\.weapon === 'autocannon'\) showArmorHint\(\)/)
  // The A-10 resolves its weapons through real armour families: bombs use the
  // blast profile, cannon bursts use the 30 mm autocannon profile.
  assert.doesNotMatch(main, /applyForestThreatHit\(\s*event\.id,\s*1e9,/)
  assert.match(
    main,
    /forestThreats\.blast\(\s*event\.x,\s*event\.z,\s*event\.blastRadius,\s*event\.damage,\s*0,\s*'bomb',?\s*\)/,
  )
  assert.match(
    main,
    /applyForestThreatHit\(\s*event\.id,\s*event\.damage,[\s\S]*?'autocannon',?\s*\)/,
  )
  // Help copy tells the player which weapons work and how many hits they need.
  assert.ok(forestHud.includes('2 rudal untuk T-90M3 dan 3 rudal untuk Merkava Mark IV'))
  assert.ok(forestHud.includes('senapan mesin 7,62 mm (M240C) dan .50 cal (Humvee) memantul'))
  assert.ok(forestHud.includes('sekitar 250 butir tepat sasaran untuk T-90M3 dan 500 butir untuk Merkava Mark IV'))
})
