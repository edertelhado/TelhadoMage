import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { parseNcnnProgress, nativeDirCandidates } from '../src/main/ai/nativeUpscale.js'

test('progresso ncnn: linhas de porcentagem do stderr', () => {
  assert.equal(parseNcnnProgress('16.67%'), 17)
  assert.equal(parseNcnnProgress('  50.00%  '), 50)
  assert.equal(parseNcnnProgress('100.00%'), 100)
  assert.equal(parseNcnnProgress('[0 AMD Radeon] queueC=1'), null)
  assert.equal(parseNcnnProgress(''), null)
})

test('diretórios candidatos: resources empacotado primeiro, dev depois', () => {
  assert.deepEqual(nativeDirCandidates('/res', '/app'), [
    join('/res', 'native'),
    join('/app', 'build', 'native')
  ])
  assert.deepEqual(nativeDirCandidates(null, '/app'), [join('/app', 'build', 'native')])
  assert.deepEqual(nativeDirCandidates('/res', null), [join('/res', 'native')])
})
