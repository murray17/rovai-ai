# Contributing a Runtime integration

[简体中文](agent-integrations.zh-CN.md) · [Agent setup guide](https://rovai.dev/docs/agent-setup.html)

Before adding an adapter or changing an existing one, check the Runtime’s minimum version, execution protocol, feature limits and supported host platforms. [Runtime compatibility matrix](../docs/runtime-compatibility.md#runtime-compatibility-matrix) · [Platform availability](../docs/runtime-compatibility.md#platform-admission)

1. Identify the adapter and its platform policy in the [Core registry](../crates/rovai-core/src/agent_runtime_adapter.rs). The [Runtime architecture guide](../docs/architecture/runtime-catalog-boundaries.md) links to the relevant host and product rules.
2. Use the [integration checklist](../docs/development/runtime-integration-checklist.md) to compare the native protocol with an existing adapter. Record what you observed for authentication, model selection, permissions, session recovery and cleanup.
3. Verify the change on the target platform using the [Runtime smoke workflow](../docs/development/testing.md#真实-runtime-smoke). When the supported scope changes, update the compatibility matrix and link the versioned evidence.
