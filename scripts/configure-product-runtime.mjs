export async function configureProductRuntime(request, adapterKind, agentIds) {
  const deferred = ['claude-code-cli', 'trae-cn-cli', 'opencode-cli', 'kilo-cli', 'minimax-code-cli', 'goose-cli'].includes(adapterKind)
  const checked = await request('runtime.product.check', { runtimeKind: adapterKind })
  const installation = (await request('runtime.installations.list')).find(candidate =>
    candidate.adapterKind === adapterKind && candidate.installationClass === 'managed_default'
      && candidate.authScope === 'default' && candidate.memberRuntimeDefaults)
  const status = installation?.snapshot?.probeStatus
  if (!installation || !(checked.ready || (deferred && [undefined, 'light_ready', 'installed_unverified'].includes(status)))) {
    throw new Error(`Managed Product Runtime is not ready: ${adapterKind} (${checked.outcome})`)
  }

  // members.get reports static availability even after a successful product check.
  for (const agentId of agentIds) {
    const profile = await request('members.get', { agentId })
    const { model, permissions } = installation.memberRuntimeDefaults
    const configured = await request('members.runtime.set', {
      commandId: crypto.randomUUID(),
      command: { agentId, expectedVersion: profile.version, adapterKind, model, permissions }
    })
    if (configured.status !== 'applied') {
      throw new Error(`Runtime selection failed for ${agentId}: ${configured.code}`)
    }
    const member = await request('members.get', { agentId })
    if (member.runtimeConfiguration?.adapterKind !== adapterKind
        || !['ready', 'installed_unverified'].includes(member.runtimeReadiness?.status)) {
      throw new Error(`Runtime not resolved for ${agentId}: ${member.runtimeReadiness?.status}`)
    }
  }
  return installation
}
