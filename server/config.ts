/**
 * Agent Gate — config.ts
 * Edit this file to configure your setup.
 */

export const CONFIG = {
  // Server
  PORT: 3141,

  // Secret key — agents must send this in the Authorization header
  // Change this to something random before using
  SECRET_KEY: "agent-gate-secret-change-me",

  // Pushover — get your keys at https://pushover.net
  // App token: create an app at pushover.net/apps/build
  // User key:  find on your pushover.net dashboard
  PUSHOVER_TOKEN: "asw68emdwafq8ydi5cip856vgi4mvs",
  PUSHOVER_USER:  "ua2sapa3vwwt5u6xc6h41gwqtyxuhi",

  // How long to wait for approval before auto-rejecting (ms)
  APPROVAL_TIMEOUT_MS: 120_000, // 2 minutes

  // Tools that ALWAYS require approval regardless of agent
  SENSITIVE_TOOLS: [
    "fs_write",
    "str_replace",
    "fs_append",
    "delete_file",
    "execute_pwsh",
    "smart_relocate",
    "semantic_rename",
  ],

  // Tools that are ALWAYS auto-approved (never blocked)
  AUTO_APPROVE_TOOLS: [
    "read_file",
    "read_code",
    "grep_search",
    "file_search",
    "list_directory",
    "todo_list",
  ],

  // Agent display names (for the UI)
  AGENT_NAMES: {
    "kiro":    "Kiro",
    "default": "Agent",
  } as Record<string, string>,
};
