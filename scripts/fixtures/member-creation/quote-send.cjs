const assert = require('node:assert/strict')

module.exports = async function quoteSend({ window, renderer, run, wait, click, shape }) {
  await window.loadFile(renderer, { query: { flow: 'quote-send', shape } })
  const sends = 'window.memberCreationQA.calls.filter(call => call.method === "thread.messages.send")'
  const send = '.composer:has(#camp-message) .composer-actions .composer-primary-action.is-send'
  const source = '[data-message-quote-body="review-message-1"]'
  await wait(`document.querySelector('#camp-message[contenteditable=true]') && !!document.querySelector('${source}')`)
  await run(`getSelection().selectAllChildren(document.querySelector('${source}'))`)
  await wait('!!document.querySelector(".message-quote-selection-toolbar > button")')
  await click('.message-quote-selection-toolbar > button')
  await wait('!!document.querySelector(".composer-box .message-quotes-trigger")')
  await wait('document.activeElement.matches(".message-quote-note-pill textarea")')

  assert.equal(await run(`document.querySelector('${send}').disabled`), true)
  await click(send)
  assert.equal(await run(`${sends}.length`), 0)

  await click('.composer-box .message-quotes-trigger')
  await wait('!!document.querySelector(".message-quote-note-input")')
  await click('.message-quote-note-input')
  await window.webContents.insertText('请说明依据')
  await wait(`!!document.querySelector('${send}:not(:disabled)')`)
  await click(send)
  await wait(`${sends}.length || !!document.querySelector('.composer-invite-error')`)
  assert.equal(await run('document.querySelector(".composer-invite-error")?.textContent'), undefined)
  const requests = await run(sends)
  assert.equal(requests.length, 1)
  const { threadId, content, quotes, sourceAttachments } = requests[0].params
  assert.equal(content.segments.length, 0)
  assert.deepEqual(sourceAttachments, [])
  assert.deepEqual(quotes.map(q => [q.text, q.userNote]), [['请核对这段原文', '请说明依据']])

  // Reopen the thread to check the saved message as well as the optimistic row.
  const row = '[data-message-id="review-message-2"]'
  const tag = row + ' .message-quotes-trigger'
  const displayed = `!!document.querySelector('${tag}') && !document.querySelector('.composer-box .message-quotes-trigger')`
  await wait(displayed)
  assert.equal(await run(`!!document.querySelector('${row} .message-bubble')`), false, 'a default recipient alone does not create a bubble')
  await click('.rail-button[aria-label="队员"]')
  await wait('!document.querySelector("#camp-message")')
  await click(`[data-thread-id="${threadId}"] .camp-nav-open`)
  await wait(displayed)
  assert.equal(await run(`!!document.querySelector('${row} .message-bubble')`), false)
  assert.equal(await run(`document.querySelector('${tag}').textContent`), '引用 1 段')
  await click(tag)
  await wait('!!document.querySelector(".message-quotes-popover .message-quote-note-text")')
  assert.equal(await run(`document.querySelector('.message-quote-full-text').textContent`), quotes[0].text)
  assert.equal(await run(`document.querySelector('.message-quote-note-text').textContent`), quotes[0].userNote)
  assert.equal(await run(`${sends}.length`), 1)
}
