import { positions, tunings } from '../src/music.ts'
import { classify, trainingFrets, type Example } from '../src/timbre.ts'
import { readFileSync } from 'node:fs'

const references: Example[] = JSON.parse(readFileSync('src/references.json', 'utf8'))
const tuning = tunings['E Standard']
const boundary = references.findIndex((e, i) => i > 0 && e.index < references[i - 1].index)
if (boundary < 0) throw new Error('Expected both Guitar-TECHS players')
const players = [references.slice(0, boundary), references.slice(boundary)]

function evaluate(samples: Example[], training: Example[]) {
  let total = 0,
    matches = 0,
    correct = 0,
    baseline = 0,
    combined = 0
  for (const sample of samples) {
    const options = positions(tuning[sample.index] + sample.fret, tuning)
    if (options.length < 2) continue
    const estimate = classify(sample, options, training)
    total++
    if (estimate) matches++
    if (estimate?.index === sample.index) correct++
    if (options[0].index === sample.index) baseline++
    if ((estimate ?? options[0]).index === sample.index) combined++
  }
  console.log({ total, matches, correct, baseline, combined })
}

for (const [i, player] of players.entries()) {
  console.log('P' + (i + 1) + ' with only the other guitar as reference')
  evaluate(player, players[1 - i])
  console.log('P' + (i + 1) + ' with personal calibration, excluding calibration frets')
  evaluate(
    player.filter((e) => !trainingFrets.includes(e.fret)),
    player.filter((e) => trainingFrets.includes(e.fret)),
  )
}
