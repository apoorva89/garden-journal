const gitTools = [
  'Bash(git diff *)', 'Bash(git log *)',
  'Bash(git show *)', 'Bash(git status *)',
];
const reviewRoles = new Set([
  'plan-reviewer', 'pr-reviewer-a', 'pr-reviewer-b', 'test-reviewer',
]);
const writingRoles = new Set(['plan-writer', 'retro-writer']);
const implementationRoles = new Set(['implementer', 'fix-agent']);
const opusRoles = new Set([
  'plan-writer', 'question-resolver', 'pr-reviewer-a',
]);

export const executionRoles = Object.freeze([
  ...reviewRoles, ...writingRoles, ...implementationRoles,
  'question-resolver', 'portfolio-tracker', 'test-writer', 'device-test-writer',
]);

export function providerCommand({ provider, role, plan, model }) {
  const knownRole = executionRoles.includes(role);
  if (!knownRole) throw new TypeError(`Unknown execution role: ${role}`);
  if (provider !== 'claude' && provider !== 'codex') {
    throw new TypeError('provider must be claude or codex');
  }
  if (model !== undefined && (typeof model !== 'string' || !model.trim())) {
    throw new TypeError('model must be a nonempty string');
  }
  if (plan !== undefined &&
      (typeof plan !== 'string' ||
       !/^docs\/exec-plans\/active\/[a-zA-Z0-9][a-zA-Z0-9-]*\.md$/.test(plan))) {
    throw new TypeError('plan must name a Markdown file in docs/exec-plans/active');
  }
  if ((writingRoles.has(role) || role === 'question-resolver' || role === 'test-writer' || role === 'device-test-writer') && !plan) {
    throw new TypeError(`${role} requires a plan path`);
  }

  if (provider === 'codex') {
    const isImpl = implementationRoles.has(role);
    // danger-full-access removes the macOS Seatbelt deny-all mach-lookup rule embedded in
    // workspace-write: (deny mach-lookup (xpc-service-name-prefix "")). That rule blocks
    // browser subprocess launch (bootstrap_check_in permission denied 1100). Implementer
    // and fix-agent need to spawn browser processes for Playwright tests.
    // The broader privilege delta vs workspace-write: unrestricted filesystem writes
    // (no writable_roots scoping) and unrestricted outbound network (no network_access
    // flag needed). Both are acceptable because these roles run trusted in-repo code.
    const sandboxMode = reviewRoles.has(role) ? 'read-only'
      : (isImpl || role === 'test-writer') ? 'danger-full-access'
      : 'workspace-write';
    // question-resolver and device-test-writer need outbound network for api.github.com via gh.
    // sandbox_workspace_write flags do not apply to danger-full-access.
    const implFlags = !isImpl && (role === 'question-resolver' || role === 'device-test-writer') ? [
      '-c', 'sandbox_workspace_write.network_access=true',
    ] : [];
    return [
      'codex', 'exec',
      '--sandbox', sandboxMode,
      '-c', 'approval_policy="never"',
      ...implFlags,
      '--ephemeral',
      ...(model ? ['--model', model] : []),
      '-',
    ];
  }

  let tools = ['Read', ...gitTools];
  if (role === 'retro-writer') {
    tools = [
      'Read', `Edit(${plan})`, `Write(${plan})`,
      'Edit(docs/portfolio-evidence.md)', 'Write(docs/portfolio-evidence.md)',
      'Edit(docs/portfolio-verified.md)', 'Write(docs/portfolio-verified.md)',
      ...gitTools,
    ];
  } else if (writingRoles.has(role)) {
    tools = ['Read', `Edit(${plan})`, `Write(${plan})`, ...gitTools];
  } else if (role === 'question-resolver') {
    tools = [
      'Read', `Edit(${plan})`, ...gitTools, 'WebSearch',
      'Bash(gh issue create *)', 'Bash(gh issue view *)',
      'Bash(gh issue comment *)', 'Bash(gh issue close *)',
    ];
  } else if (implementationRoles.has(role)) {
    tools = [
      'Read', 'Edit', 'Write',
      'Bash(git add *)', 'Bash(git commit *)', ...gitTools,
      'Bash(npm run lint)', 'Bash(npm run test)',
      'Bash(npm run test:e2e)', 'Bash(npm run build)',
      'Bash(npx tsc *)',
    ];
  } else if (role === 'test-writer') {
    tools = [
      'Read', 'Edit', 'Write',
      'Bash(git add *)', 'Bash(git commit *)', ...gitTools,
      'Bash(npm run test)', 'Bash(npm run test:e2e)',
      'Bash(npx tsc *)',
    ];
  } else if (role === 'portfolio-tracker') {
    tools = ['Read', 'Edit(docs/portfolio-evidence.md)', 'Write(docs/portfolio-evidence.md)'];
  } else if (role === 'device-test-writer') {
    tools = [
      'Read', ...gitTools,
      'Bash(gh issue create *)',
      'Bash(gh pr comment *)',
    ];
  }
  const toolTypes = [...new Set(tools.map((tool) => tool.split('(')[0]))];
  return [
    'claude', '-p',
    '--model', model || (
      opusRoles.has(role) ? 'claude-opus-4-8' : 'claude-sonnet-4-6'
    ),
    '--output-format', 'json',
    '--permission-mode', 'dontAsk',
    '--tools', toolTypes.join(','),
    '--allowedTools', tools.join(','),
    '--strict-mcp-config',
    '--mcp-config', '{"mcpServers":{}}',
  ];
}
