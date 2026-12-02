const assert = require('node:assert/strict')

// Runs inside the fixture document so tokens resolve on the actual page, including Memory's neutral palette.
function measure(group, item, selected) {
  const track = document.querySelector(group)
  const option = track.querySelector(selected)
  const other = [...track.querySelectorAll(item)].find(node => node !== option)
  const target = option.querySelector('input') ?? (option.previousElementSibling?.matches('input') ? option.previousElementSibling : option)
  const probe = track.appendChild(document.createElement('i'))
  probe.style.forcedColorAdjust = 'none'
  const color = value => {
    probe.style.color = value
    return getComputedStyle(probe).color
  }
  const surface = getComputedStyle(track)
  const style = getComputedStyle(option)
  const otherStyle = getComputedStyle(other)
  const forced = matchMedia('(forced-colors: active)').matches
  const focused = target.matches(':focus-visible')
  const edge = forced ? 'Highlight' : focused ? 'var(--line-strong)' : 'var(--line)'
  const fill = forced ? 'Canvas' : focused ? 'var(--surface-hover)' : 'var(--surface-raised)'
  const result = {
    track: [surface.padding, surface.borderRadius, surface.borderWidth, forced || surface.backgroundColor === color('var(--surface-subtle)')],
    option: [option.getBoundingClientRect().height, style.fontSize, style.borderRadius, style.fontWeight],
    border: [style.borderTopWidth, style.borderTopStyle, style.borderTopColor === color(edge)],
    borderColor: style.borderTopColor,
    otherBorder: [otherStyle.borderTopWidth, otherStyle.borderTopColor === color(forced ? 'Canvas' : 'transparent')],
    otherBorderColor: otherStyle.borderTopColor,
    fill: style.backgroundColor === color(fill),
    focused,
    outline: style.outlineStyle,
    decoration: style.textDecorationLine,
    width: option.getBoundingClientRect().width
  }
  probe.remove()
  return result
}

async function checkSegmentedControl({ run, send }, group, item, selected) {
  const args = [group, item, selected].map(value => JSON.stringify(value)).join(', ')
  const snapshot = () => run('(' + measure.toString() + ')(' + args + ')')
  await send('Emulation.setFocusEmulationEnabled', { enabled: true })
  try {
    for (const forced of [false, true]) {
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: forced ? 'active' : 'none' }] })
      // Enter the actual group by keyboard, including its native radio or roving tab stop.
      await run('(() => { const stop = document.createElement("button"); document.querySelector(' + JSON.stringify(group) +
        ').before(stop); stop.focus(); stop.addEventListener("blur", () => stop.remove(), { once: true }) })()')
      const rest = await snapshot()
      for (const type of ['keyDown', 'keyUp']) {
        await send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
      }
      const focus = await snapshot()
      assert.equal(rest.focused, false, group)
      assert.equal(focus.focused, true, group)
      assert.equal(focus.width, rest.width, group)
      for (const state of [rest, focus]) {
        assert.deepEqual(state.track, ['3px', '6px', '0px', true], group)
        assert.deepEqual(state.option, [28, '12px', '4px', '400'], group)
        assert.deepEqual(state.border, ['1px', 'solid', true], group)
        assert.deepEqual(state.otherBorder, ['1px', true], group)
        assert.notEqual(state.borderColor, state.otherBorderColor, group)
        assert.equal(state.fill, true, group)
      }
      assert.equal(focus.outline, 'none', group)
      if (forced) assert.equal(focus.decoration, 'underline', group)
      else assert.notEqual(focus.borderColor, rest.borderColor, group)
    }
  } finally {
    await send('Emulation.setEmulatedMedia', { features: [] })
    await run('document.activeElement?.blur()')
  }
}

async function checkElectronSegmentedControl(window, ...selectors) {
  const contents = window.webContents
  contents.debugger.attach('1.3')
  try {
    await checkSegmentedControl({
      run: expression => contents.executeJavaScript(expression, true),
      send: (method, params) => contents.debugger.sendCommand(method, params)
    }, ...selectors)
  } finally {
    contents.debugger.detach()
  }
}

module.exports = { checkSegmentedControl, checkElectronSegmentedControl }
