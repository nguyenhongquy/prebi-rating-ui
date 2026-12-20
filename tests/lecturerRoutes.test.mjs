import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { resolveLecturerPilotRoute } = require(process.env.PREBI_LECTURER_ROUTES_MODULE)

test('lecturer pilot defaults to preparation and only permits its three G1.1 views', () => {
  assert.deepEqual(resolveLecturerPilotRoute(''), {
    workflow: 'preparation',
    view: null,
    search: '?workflow=preparation',
  })

  for (const view of ['analysis', 'feedback', 'export']) {
    assert.deepEqual(resolveLecturerPilotRoute(`?workflow=g1.1&view=${view}`), {
      workflow: 'g1.1',
      view,
      search: `?workflow=g1.1&view=${view}`,
    })
  }
})

test('unknown, duplicated and excluded workflow routes fail closed to preparation', () => {
  for (const search of [
    '?workflow=pairwise',
    '?workflow=evaluation',
    '?workflow=review',
    '?workflow=g1',
    '?workflow=lecturer',
    '?workflow=unknown',
    '?workflow=g1.1&view=unknown',
    '?workflow=g1.1&view=pairwise',
    '?workflow=g1.1&view=feedback&view=export',
    '?workflow=g1.1&workflow=pairwise',
  ]) {
    const route = resolveLecturerPilotRoute(search)
    assert.equal(route.workflow, 'preparation', search)
    assert.equal(route.search, '?workflow=preparation', search)
  }
})

test('preparation handoff marker survives canonical G1.1 route resolution', () => {
  assert.deepEqual(resolveLecturerPilotRoute('?workflow=g1.1&preparationComplete=1'), {
    workflow: 'g1.1',
    view: 'analysis',
    search: '?workflow=g1.1&view=analysis&preparationComplete=1',
  })
})
