const assert = require('node:assert/strict')

const failures = [
  ['runtime', '.settings-panel-runtime', 'runtime.status.get'],
  ['mcp', '.settings-panel-mcp', 'mcp.config.get'],
  ['skills', '.settings-panel-skills', 'nativeSkills.list'],
  ['toolbox', '.settings-panel-toolbox', 'toolbox.list'],
  ['monitoring', '.monitoring-state.is-error', 'monitoring.snapshot'],
  ['diagnostics', '.diagnostics-state-error', 'diagnostics.check'],
  ['memory', '.memory-capability-error', 'preferences.memory.get'],
  ['teams', '.team-first-workspace', 'teams.list']
]
const segments = [
  ['general', '.general-language-options', 'label.selected'],
  ['appearance', '.settings-panel-appearance .segments', 'label:has(input:checked)'],
  ['automations', '.automation-filter-tabs', 'button[aria-pressed="true"]']
]

module.exports = async function checkReadFeedback({ load, run, waitFor, send }) {
  const cases = []
  async function open(page) {
    const entry = ['teams', 'automations'].includes(page) ? { kind: page } : { kind: 'settings', section: page }
    await waitFor('window.missionQA?.openPage && document.querySelector(".mission-board")', 'initial workspace')
    await run(`window.missionQA.openPage(${JSON.stringify(entry)})`)
  }
  for (const [page, scope, method] of failures) {
    await load(method)
    await open(page)
    const selector = `:is(${scope}.read-failure, ${scope} .read-failure)[role="alert"]`
    const card = `document.querySelector(${JSON.stringify(selector)})`
    await waitFor(`${card}?.querySelector('button')`, `${page} retry button`)
    const shape = await run(`(() => {
      const card = ${card}, retry = card.querySelector('button')
      const style = getComputedStyle(card), icon = getComputedStyle(card, '::before')
      const probe = card.appendChild(document.createElement('i'))
      const color = token => { probe.style.color = 'var(' + token + ')'; return getComputedStyle(probe).color }
      const colors = [style.backgroundColor === color('--surface-raised'), style.borderColor === color('--line'),
        icon.backgroundColor === color('--danger'), getComputedStyle(retry).backgroundColor === color('--surface-muted')]
      probe.remove()
      return { reason: card.innerText.trim().length > retry.innerText.trim().length, retry: retry.innerText.trim(), colors,
        border: style.borderWidth, radius: style.borderRadius, icon: [icon.width, icon.height], button: getComputedStyle(retry).height }
    })()`)
    assert.deepEqual(shape, { reason: true, retry: '重试', colors: [true, true, true, true],
      border: '1px', radius: '8px', icon: ['16px', '16px'], button: '28px' }, page)
    const reads = `window.missionQA.calls.filter(call => call.method === ${JSON.stringify(method)}).length`
    const before = await run(reads)
    await run(`${card}.querySelector('button').click()`)
    await waitFor(`${reads} > ${before}`, `${page} retry must repeat ${method}`)
    cases.push(page)
  }
  for (const [page, group, selected] of segments) {
    await load('')
    await open(page)
    if (page === 'automations') {
      const create = '[...document.querySelectorAll("main button.primary-button")].find(button => button.getClientRects().length)'
      await waitFor(create, 'new scheduled task')
      await run(`${create}.click()`)
    }
    await send('Emulation.setFocusEmulationEnabled', { enabled: true })
    for (const language of ['zh-CN', 'en']) {
      await run(`window.missionQA.setLanguage(${JSON.stringify(language)})`)
      const track = `document.querySelector(${JSON.stringify(group)})`
      const option = `${track}?.querySelector(${JSON.stringify(selected)})`
      await waitFor(`document.documentElement.lang === ${JSON.stringify(language)} && ${option}`, `${page} in ${language}`)
      if (page === 'general') assert.equal(await run(`${option}.querySelector('input:checked')?.value`), language)
      const style = `(() => {
        const option = ${option}, s = getComputedStyle(option)
        return { background: s.backgroundColor, shadow: s.boxShadow, outline: s.outlineStyle, height: s.height, font: s.fontSize }
      })()`
      // Put a tab stop immediately before the group. Chromium still chooses which option receives Tab.
      await run(`(() => {
        const group = ${track}, before = document.createElement('button')
        group.before(before); before.focus(); before.addEventListener('blur', () => before.remove(), { once: true })
      })()`)
      const rest = await run(style)
      for (const type of ['keyDown', 'keyUp']) {
        await send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
      }
      await waitFor(`${option}.contains(document.activeElement) && document.activeElement.matches(':focus-visible')`, `${page} selected option receives Tab in ${language}`)
      const focused = await run(style)
      assert.equal(focused.height, '28px', page)
      assert.equal(focused.font, '12px', page)
      assert.notEqual(focused.background, rest.background, page)
      assert.match(focused.shadow, /inset/, page)
      assert.notEqual(focused.shadow, rest.shadow, page)
      assert.equal(focused.outline, 'none', page)
      cases.push(`${page} Tab · ${language}`)
    }
  }
  return cases
}
