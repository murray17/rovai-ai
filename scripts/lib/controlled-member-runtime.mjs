import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fakeCodexAcceptanceRuntime } from '../fixtures/controlled-codex.mjs'
import { assertUserDataIsIsolated } from './dev-desktop.mjs'

// Seed only a closed acceptance profile. The fixture answers locally over stdio.
export async function installControlledMemberRuntime(dataDir, memberIds) {
  const executable = join(assertUserDataIsIsolated(dataDir), 'codex-fixture.mjs')
  const source = fakeCodexAcceptanceRuntime()
  await writeFile(executable, source, { mode: 0o700, flag: 'wx' })
  const id = 'codex-acceptance'
  const fingerprint = 'sha256:' + createHash('sha256').update(source).digest('hex')
  const permissions = { sandbox_mode: 'workspace-write', approval_policy: 'on-request' }
  const permissionOptions = Object.entries(permissions).map(([key, value]) => ({
    key, label: key, description: '', valueType: 'enum', choices: [{ value, label: value }],
    recommendedValue: value, scope: 'session', risk: 'normal', supported: true, required: true, unsupportedReason: null
  }))
  const db = new DatabaseSync(join(dataDir, 'rovai.sqlite'))
  try {
    db.exec('BEGIN')
    db.prepare(`INSERT INTO runtime_startup_setting(runtime_kind,revision,configuration_json,updated_at)
      VALUES ('codex-cli',1,?,datetime('now'))
      ON CONFLICT(runtime_kind) DO UPDATE SET revision=revision+1,configuration_json=excluded.configuration_json`)
      .run(JSON.stringify({ programPath: executable, environment: [] }))
    db.exec(`DELETE FROM adapter_installation WHERE adapter_kind='codex-cli' AND auth_scope='default' AND installation_class='managed_default'`)
    db.prepare(`INSERT INTO adapter_installation(
      id,adapter_kind,executable_path,command_name,installation_class,source,auth_scope,enabled,generation,path_state,version,created_at,updated_at
    ) VALUES (?,'codex-cli',?,'codex','managed_default','known_location','default',1,1,'valid',1,datetime('now'),datetime('now'))`)
      .run(id, executable)
    db.prepare(`INSERT INTO adapter_capability_snapshot(
      installation_id,reported_version,executable_fingerprint,authentication_status,probe_status,permission_schema_version,
      permission_schema_digest,capabilities_json,protocols_json,model_catalog_json,permission_options_json,observed_at,
      last_attempted_at,last_successful_probe_at,native_session_compatibility_key
    ) VALUES (?,'acceptance',?,'authenticated','ready',1,'sha256:fixture-permissions',?,'["codex-app-server-v2"]',?,?,
      datetime('now'),datetime('now'),datetime('now'),'codex-cli:app-server-v2')`).run(
      id, fingerprint, JSON.stringify(['app_server.initialize', 'model.list', 'structured_permission_request']),
      JSON.stringify([{ id: 'fixture-model', displayName: 'Local fixture', isDefault: true, hidden: false, deprecated: false, options: [] }]),
      JSON.stringify(permissionOptions))
    const bind = db.prepare(`UPDATE agent_profile SET selected_runtime_adapter_kind='codex-cli',default_runtime_installation_id=?,
      default_model_selection_json='{"mode":"runtime_default"}',default_permission_config_json=? WHERE id=?`)
    for (const memberId of memberIds) {
      const result = bind.run(id, JSON.stringify({ adapterKind: 'codex-cli', schemaVersion: 1, values: permissions }), memberId)
      assert.equal(result.changes, 1)
    }
    db.exec('COMMIT')
  } finally {
    db.close()
  }
}
