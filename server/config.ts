/**
 * Agent Gate — config.ts
 * Secrets are read from environment variables.
 * Set these on Railway: AGENT_GATE_SECRET, PUSHOVER_TOKEN, PUSHOVER_USER
 */

export const CONFIG = {
  PORT: parseInt(process.env.PORT ?? "3141"),

  SECRET_KEY:    process.env.AGENT_GATE_SECRET ?? "agent-gate-secret-change-me",
  PUSHOVER_TOKEN: process.env.PUSHOVER_TOKEN   ?? "",
  PUSHOVER_USER:  process.env.PUSHOVER_USER    ?? "",

  APPROVAL_TIMEOUT_MS: 120_000,

  SENSITIVE_TOOLS: [
    "fs_write",
    "str_replace",
    "fs_append",
    "delete_file",
    "execute_pwsh",
    "smart_relocate",
    "semantic_rename",
  ],

  AUTO_APPROVE_TOOLS: [
    "read_file",
    "read_code",
    "grep_search",
    "file_search",
    "list_directory",
    "todo_list",
  ],

  AGENT_NAMES: {
    "kiro":    "Kiro",
    "default": "Agent",
  } as Record<string, string>,
};
