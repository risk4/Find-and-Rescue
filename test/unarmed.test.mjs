import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  boatSpecs,
  helicopterSpecs,
  isArmedCraft,
} from '../src/simulation/models.ts'
import { craftHelp } from '../src/rescue/hud.ts'

const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
const hud = readFileSync(new URL('../src/rescue/hud.ts', import.meta.url), 'utf8')
const controls = readFileSync(new URL('../src/simulation/controls.ts', import.meta.url), 'utf8')
const shell = readFileSync(new URL('../index.html', import.meta.url), 'utf8')

test('Rescue 45 and the rescue helicopter are unarmed with no torpedoes or ammunition', () => {
  const rescueBoat = boatSpecs.rescue
  const rescueHeli = helicopterSpecs.rescue
  for (const spec of [rescueBoat, rescueHeli]) {
    assert.equal(isArmedCraft(spec), false)
    assert.deepEqual(spec.armament, [])
    assert.equal(spec.gun, undefined)
    assert.equal(spec.ammo, undefined)
    assert.equal(spec.torpedoes, undefined)
  }
  for (const id of ['rbs3']) assert.equal(isArmedCraft(boatSpecs[id]), true)
  for (const id of ['mh60r', 'apache', 'k52']) assert.equal(isArmedCraft(helicopterSpecs[id]), true)
})

test('Only armed craft can launch or carry torpedoes', () => {
  assert.match(main, /gun = isArmedCraft\(spec\) && spec\.gun \? new Gun\(spec\.gun\) : null/)
  assert.match(main, /if \(!gun\) \{[\s\S]*torpedoes\.shots\.length = 0[\s\S]*torpedoes\.cooldown = 0/)
  assert.match(main, /if \(gun && controls\.autoFire && torpedoes\.update\(/)
  assert.match(main, /if \(gun\) torpedoes\.step\(/)
  assert.doesNotMatch(main, /if \(controls\.autoFire && torpedoes\.update\(/)
  assert.match(controls, /private get armed\(\)[\s\S]*isArmedCraft\(spec\)/)
  assert.match(controls, /this\.touch\?\.setArmed\(this\.armed\)/)
  assert.doesNotMatch(controls, /spec\.gun \? ' · Q Tembak' : ''/)
  assert.ok(controls.includes('Tembak otomatis aktif · model penyelamat tanpa senjata, pilih model tempur untuk memakainya'))
  assert.ok(controls.includes('Tembak otomatis mati · model penyelamat tanpa senjata'))
  assert.match(hud, /this\.armed[\s\S]*torpedo/i)
  assert.match(shell, /Rescue 45 dan helikopter Rescue tanpa senjata dan torpedo/)
})

test('Unarmed craft help focuses on speed and never advertises weapons', () => {
  for (const craft of ['boat', 'helicopter']) {
    const text = craftHelp(craft, false).join(' ')
    assert.match(text, /kecepatan/)
    assert.doesNotMatch(text, /torpedo|senapan|tembak|tahan <b>Q/i)
    const armed = craftHelp(craft, true).join(' ')
    assert.match(armed, /senapan mesin/)
    assert.match(armed, /torpedo anti-kapal selam/)
    assert.match(armed, /tombol <b>Tembak<\/b>/)
    assert.match(armed, /tahan <b>Q<\/b>/)
  }
})

test('Unarmed summary and creature warnings stay free of firing orders', () => {
  assert.match(hud, /this\.armed\s*\n\s*\? 'Tidak ada korban yang berhasil diselamatkan\. Coba lagi dan tembak/)
  assert.ok(hud.includes('Coba lagi dan jemput korban lebih cepat.'))
  assert.match(hud, /this\.armed\s*\n\s*\? 'Pterosaurus mencengkeram satu korban\. Tembak/)
  assert.ok(hud.includes('Jauhilah dan selamatkan korban berikutnya lebih cepat.'))
  assert.ok(hud.includes('Segera menjauh dan hindari jalur serangannya.'))
  assert.match(hud, /this\.armed\s*\n\s*\? 'Spinosaurus mencapai satu korban\. Tembak/)
  assert.ok(hud.includes('Jauhi spinosaurus dan selamatkan korban berikutnya lebih cepat.'))
  assert.ok(hud.includes('Jauhi jalurnya dan andalkan kecepatan untuk menjauh.'))
  assert.match(hud, /this\.armed\s*\n\s*\? 'Kendaraan mengalami kerusakan\. Menjauh atau balas dengan senapan dan torpedo\.'/)
  assert.ok(hud.includes('Menjauh dari jalurnya atau gunakan model tempur untuk menembaknya.'))
})

test('Settings cards for rescue models stay free of weapon labels', () => {
  const cut = shell.indexOf('<!--\nThe MIT License')
  const html = cut === -1 ? shell : shell.slice(0, cut)
  const boatLabel = html.match(/name="boat" value="rescue"[^\n]*<\/label>/)?.[0] ?? ''
  const heliLabel = html.match(/name="heli" value="rescue"[^\n]*<\/label>/)?.[0] ?? ''
  assert.ok(boatLabel.includes('Rescue 45'))
  assert.ok(heliLabel.includes('Helikopter SAR'))
  for (const label of [boatLabel, heliLabel]) {
    assert.doesNotMatch(label, /torpedo|senapan|senjata|amunisi|Q menembak|meriam/i)
  }
  assert.match(html, /Rescue 45 dan helikopter Rescue tanpa senjata dan torpedo/)
  assert.match(html, /Senjata model tempur \(senapan mesin dan torpedo anti-kapal selam\)/)
})
