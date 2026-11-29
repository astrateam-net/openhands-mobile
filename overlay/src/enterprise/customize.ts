// Customize (Skills, MCP, Plugins) for both kinds of connection. A direct
// agent-server keeps upstream's calls (src/api/settings.ts, skills.ts,
// plugins.ts). Enterprise uses the app server, the way Canvas's cloud services
// do (api/cloud/settings-service.api.ts, skills-service.api.ts):
//
// - settings: GET /api/v1/settings answers flat fields (`disabled_skills`,
//   `mcp_config`, `inherited_marketplaces`, `registered_marketplaces`);
//   POST /api/v1/settings takes flat app preferences and deep-merges
//   `agent_settings_diff` (settings_router.py, store_settings).
// - skills: GET /api/v1/skills/search, paged.
// - plugins: Enterprise has no per-user installed-plugins store (Canvas lists
//   none on a cloud backend); plugins come from marketplaces — the instance's
//   and the org's (read-only) plus the user's own, whose `auto_load` is the
//   switch.

import { AgentServerError, isRecord, request, stringField } from "../api/http";
import { listInstalledPlugins, setPluginEnabled, type InstalledPlugin } from "../api/plugins";
import { getAppSettings, saveSkillEnablement, setMcpServerEnabled, type AppSettings } from "../api/settings";
import { getSkills, type SkillInfo } from "../api/skills";
import { flattenMcpConfig } from "../customize/mcp-servers";
import type { SkillEnablement } from "../customize/skill-enablement";
import type { StoredConnection } from "../storage/connection-store";
import { isEnterprise } from "./backend";

type Loose = Record<string, unknown>;

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

async function enterpriseSettings(connection: StoredConnection): Promise<Loose> {
  return request<Loose>(connection.host, connection.apiKey, "/api/v1/settings");
}

async function saveEnterpriseSettings(connection: StoredConnection, body: Loose): Promise<void> {
  await request(connection.host, connection.apiKey, "/api/v1/settings", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/** `mcp_config` is flat on the cloud response, nested under agent_settings elsewhere. */
function mcpConfigOf(settings: Loose): unknown {
  if (isRecord(settings.mcp_config) && Object.keys(settings.mcp_config).length > 0) return settings.mcp_config;
  const agent = isRecord(settings.agent_settings) ? settings.agent_settings : {};
  return agent.mcp_config ?? settings.mcp_config ?? {};
}

export async function loadSettings(connection: StoredConnection): Promise<AppSettings> {
  if (!isEnterprise(connection)) return getAppSettings(connection.host, connection.apiKey);
  const settings = await enterpriseSettings(connection);
  const prefs = isRecord(settings.app_preferences) ? settings.app_preferences : {};
  const mcpConfig = mcpConfigOf(settings);
  return {
    // Enterprise keeps only the disabled list; every other skill is on.
    enablement: { enabledSkills: undefined, disabledSkills: strings(settings.disabled_skills ?? prefs.disabled_skills) },
    mcpServers: flattenMcpConfig(mcpConfig),
    mcpConfig,
  };
}

export async function saveSkills(connection: StoredConnection, enablement: SkillEnablement): Promise<void> {
  if (!isEnterprise(connection)) return saveSkillEnablement(connection.host, connection.apiKey, enablement);
  await saveEnterpriseSettings(connection, { disabled_skills: enablement.disabledSkills });
}

export async function loadSkills(connection: StoredConnection): Promise<SkillInfo[]> {
  if (!isEnterprise(connection)) return getSkills(connection.host, connection.apiKey);
  const skills: SkillInfo[] = [];
  let pageId: string | null = null;
  do {
    const params = new URLSearchParams({ limit: "100" });
    if (pageId) params.set("page_id", pageId);
    const page = await request<Loose>(connection.host, connection.apiKey, `/api/v1/skills/search?${params.toString()}`);
    for (const item of Array.isArray(page.items) ? page.items : []) {
      if (!isRecord(item)) continue;
      const name = stringField(item, "name");
      if (!name) continue;
      skills.push({
        name,
        type: stringField(item, "type") || undefined,
        source: stringField(item, "source") || null,
        description: stringField(item, "description") || null,
        content: null,
        triggers: strings(item.triggers),
      });
    }
    pageId = typeof page.next_page_id === "string" ? page.next_page_id : null;
  } while (pageId);
  return skills;
}

/**
 * Turns one MCP server on or off. Enterprise deep-merges `agent_settings_diff`
 * and restores redacted secrets of servers sent back as read, so the whole
 * config goes back with only `enabled` changed (as Canvas's MCP pages save it).
 */
export async function setMcpEnabled(connection: StoredConnection, serverId: string, enabled: boolean): Promise<void> {
  if (!isEnterprise(connection)) return setMcpServerEnabled(connection.host, connection.apiKey, serverId, enabled);
  const config = JSON.parse(JSON.stringify(mcpConfigOf(await enterpriseSettings(connection)) ?? {})) as Loose;
  const servers = isRecord(config.mcpServers) ? config.mcpServers : config;
  const server = servers[serverId];
  if (!isRecord(server)) throw new AgentServerError(`No MCP server named ${serverId}.`, 404);
  server.enabled = enabled;
  await saveEnterpriseSettings(connection, { agent_settings_diff: { mcp_config: config } });
}

/** Marketplace rows as plugin rows; `source` says whose they are. */
export async function loadPlugins(connection: StoredConnection): Promise<InstalledPlugin[]> {
  if (!isEnterprise(connection)) return listInstalledPlugins(connection.host, connection.apiKey);
  const settings = await enterpriseSettings(connection);
  const row = (item: unknown, owner: "organization" | "personal"): InstalledPlugin[] => {
    if (!isRecord(item)) return [];
    const name = stringField(item, "name");
    if (!name) return [];
    const source = stringField(item, "source");
    const repoPath = stringField(item, "repo_path");
    return [
      {
        name,
        version: stringField(item, "ref"),
        description: [source, repoPath].filter(Boolean).join(" · ") || null,
        enabled: item.auto_load !== false,
        source: owner === "organization" ? "Organization marketplace" : "Your marketplace",
      },
    ];
  };
  return [
    ...(Array.isArray(settings.inherited_marketplaces) ? settings.inherited_marketplaces : []).flatMap((item) =>
      row(item, "organization"),
    ),
    ...(Array.isArray(settings.registered_marketplaces) ? settings.registered_marketplaces : []).flatMap((item) =>
      row(item, "personal"),
    ),
  ];
}

/** Only the user's own marketplaces can be switched; the org's are managed in Canvas. */
export async function setPluginOn(connection: StoredConnection, name: string, enabled: boolean): Promise<void> {
  if (!isEnterprise(connection)) return setPluginEnabled(connection.host, connection.apiKey, name, enabled);
  const settings = await enterpriseSettings(connection);
  const personal = (Array.isArray(settings.registered_marketplaces) ? settings.registered_marketplaces : []).filter(
    isRecord,
  );
  if (!personal.some((item) => item.name === name)) {
    throw new AgentServerError("This marketplace is set by your organization; change it in Canvas settings.", 403);
  }
  await saveEnterpriseSettings(connection, {
    registered_marketplaces: personal.map((item) => (item.name === name ? { ...item, auto_load: enabled } : item)),
  });
}
