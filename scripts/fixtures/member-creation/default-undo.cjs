const assert = require('node:assert/strict')

module.exports = async function verifyDefaultUndo({ window, renderer, run, wait, click }) {
  const projectPath = '/review/rovai-workspace'
  const storageKey = 'rovai.project-conversation-defaults.v1'
  const projectDefault = () => run(`JSON.parse(localStorage.getItem('${storageKey}') ?? '{}')['${projectPath}'] ?? null`)
  const writes = () => run(`memberCreationQA.calls.filter(call =>
    ['setNewConversationTeam', 'setNewConversationDefaults'].includes(call.method)).map(call => [call.method, call.params])`)
  const originalRoster = { memberAgentIds: ['review-member-0'], defaultLeadAgentId: 'review-member-0' }
  const selectedRoster = { memberAgentIds: ['review-member-1'], defaultLeadAgentId: 'review-member-1' }
  const originalProject = { teamId: 'team-0' }
  const newConversation = '.group-create-button[aria-label="在“rovai-workspace”中新建对话"]'
  const people = '.pending-thread-people'
  const save = '.pending-thread-save-default'
  const scopeMenu = '.pending-thread-default-scopes'
  const globalSaved = '已设为所有项目的默认'
  const projectSaved = '已设为 rovai-workspace 的默认'

  async function openDraft(variant) {
    await window.loadFile(renderer, { query: { flow: 'pending', projectGroup: '1', defaultUndo: variant } })
    await wait(`!!document.querySelector('${newConversation}:not(:disabled)')`)
    await run(`document.querySelector('${newConversation}').click()`)
    await wait(`document.querySelector('${people}')?.getAttribute('aria-label').includes('团队甲')`)
  }

  async function saveAs(name, scope = 'global') {
    await click(people)
    const option = `[...document.querySelectorAll('.pending-thread-picker .compact-option')]
      .find(button => button.querySelector('strong')?.textContent === ${JSON.stringify(name)})`
    await wait(`Boolean(${option})`)
    await run(`(${option}).click()`)
    await wait(`!!document.querySelector('${save}:not(:disabled)')`)
    await click(save)
    const item = `${scopeMenu} [role=menuitem]:${scope === 'global' ? 'last' : 'first'}-of-type`
    await wait(`!!document.querySelector('${item}')`)
    await click(item)
  }

  async function expectToast(message, actions) {
    await wait(`document.querySelector('.app-toast-message')?.textContent === ${JSON.stringify(message)}`)
    assert.equal(await run(`!!document.querySelector('.app-toast.is-success[role=status][aria-live=polite] .app-toast-glyph svg[aria-hidden=true] circle + path')`), true)
    assert.deepEqual(await run(`[...document.querySelectorAll('.app-toast-action')].map(button => button.textContent)`), actions)
  }

  async function undo(message) {
    await expectToast(message, ['撤销'])
    await click('.app-toast-action')
    await expectToast('已恢复原来的默认', [])
    await wait(`!!document.querySelector('${save}')`)
  }

  await openDraft('custom')
  await saveAs('木瓦')
  assert.equal(await projectDefault(), null)
  await undo(globalSaved)
  assert.deepEqual(await writes(), [['setNewConversationDefaults', selectedRoster], ['setNewConversationDefaults', originalRoster]])
  assert.deepEqual(await projectDefault(), originalProject)
  await run(`document.querySelector('${newConversation}').click()`)
  await wait(`document.querySelector('${people}')?.getAttribute('aria-label').includes('团队甲')`)

  await openDraft('team')
  await run("memberCreationQA.language('en')")
  await saveAs('团队乙')
  await expectToast('Saved as the default for all projects', ['Undo'])
  await click('.app-toast-action')
  await expectToast('Previous default restored', [])
  assert.deepEqual(await writes(), [['setNewConversationTeam', 'team-1'], ['setNewConversationTeam', 'team-0']])

  await openDraft('team')
  await saveAs('木瓦')
  await undo(globalSaved)
  assert.deepEqual(await writes(), [
    ['setNewConversationDefaults', selectedRoster], ['setNewConversationDefaults', originalRoster], ['setNewConversationTeam', 'team-0']
  ])

  await openDraft('first')
  await saveAs('木瓦')
  await expectToast(globalSaved, [])
  assert.deepEqual(await writes(), [['setNewConversationDefaults', selectedRoster]])

  await openDraft('custom')
  // Another tab cleared this project before the save. The tray still displays Team A.
  await run(`localStorage.removeItem('${storageKey}')`)
  await saveAs('木瓦', 'project')
  assert.deepEqual(await projectDefault(), selectedRoster)
  await undo(projectSaved)
  assert.equal(await projectDefault(), null)
  assert.deepEqual(await writes(), [])

  await openDraft('failure')
  await saveAs('木瓦')
  await wait("!!document.querySelector('.error-banner[role=alert]')")
  assert.equal(await run("document.querySelector('.app-toast, .pending-thread-default-saved') !== null"), false)
  assert.deepEqual(await projectDefault(), originalProject)
  assert.deepEqual(await writes(), [['setNewConversationDefaults', selectedRoster]])
}
