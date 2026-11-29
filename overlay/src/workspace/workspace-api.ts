// What the Files and Commits tabs read, the way Canvas reads them on Enterprise.
//
// - The file tree and file contents go through the app server
//   (`/api/v1/app-conversations/{id}/files` and `/file`): it resolves the
//   repository folder and runs the listing in the sandbox.
// - Git (changes, commits, a commit's files, diffs) goes straight to the
//   sandbox's agent-server (`/api/git/*`, git_router.py), as Canvas does for
//   commits; a phone has no CORS in the way.
//
// The repository sits at /workspace/project/<repo name> in the sandbox
// (Canvas utils/get-git-path.ts); the runtime wants absolute paths.

import { AgentServerError, isRecord, request, stringField } from "../api/http";
import type { StoredConnection } from "../storage/connection-store";
import type { SandboxEndpoint } from "../enterprise/api";

export type ChangeStatus = "ADDED" | "UPDATED" | "DELETED" | "MOVED";

export interface FileChange {
  status: ChangeStatus;
  path: string;
}

export interface Commit {
  sha: string;
  shortSha: string;
  subject: string;
  author: string;
  timestamp: string;
}

export interface FileDiff {
  original: string;
  modified: string;
}

export function repositoryRoot(selectedRepository: string | null | undefined): string {
  const name = selectedRepository?.trim().replace(/\/+$/, "").split("/").filter(Boolean).pop();
  return name ? `/workspace/project/${name.replace(/\.git$/, "")}` : "/workspace/project";
}

export function absolutePath(root: string, path: string): string {
  return path.startsWith("/") ? path : `${root}/${path.replace(/^\.\//, "")}`;
}

function toChanges(value: unknown): FileChange[] {
  return (Array.isArray(value) ? value : []).flatMap((item) => {
    if (!isRecord(item)) return [];
    const path = stringField(item, "path");
    const status = stringField(item, "status").toUpperCase() as ChangeStatus;
    return path ? [{ path, status: status || "UPDATED" }] : [];
  });
}

/** Every regular file under the repository folder, relative to it. */
export async function listFiles(connection: StoredConnection, conversationId: string): Promise<string[]> {
  const data = await request<unknown>(
    connection.host,
    connection.apiKey,
    `/api/v1/app-conversations/${encodeURIComponent(conversationId)}/files`,
  );
  return (Array.isArray(data) ? data : []).filter((item): item is string => typeof item === "string").sort();
}

/** The file's text; the server answers "" for a missing file. */
export async function readFile(
  connection: StoredConnection,
  conversationId: string,
  absolute: string,
): Promise<string> {
  const data = await request<unknown>(
    connection.host,
    connection.apiKey,
    `/api/v1/app-conversations/${encodeURIComponent(conversationId)}/file?file_path=${encodeURIComponent(absolute)}`,
  );
  return typeof data === "string" ? data : JSON.stringify(data, null, 2);
}

/** Uncommitted changes against the display base. */
export async function workingChanges(endpoint: SandboxEndpoint, root: string): Promise<FileChange[]> {
  const data = await request<unknown>(
    endpoint.host,
    endpoint.apiKey,
    `/api/git/changes?path=${encodeURIComponent(root)}`,
  );
  return toChanges(data);
}

/** Newest first; null when the agent-server predates the endpoint. */
export async function listCommits(
  endpoint: SandboxEndpoint,
  root: string,
  limit = 50,
): Promise<{ commits: Commit[]; hasMore: boolean } | null> {
  let data: unknown;
  try {
    data = await request<unknown>(
      endpoint.host,
      endpoint.apiKey,
      `/api/git/commits?path=${encodeURIComponent(root)}&limit=${limit}`,
    );
  } catch (error) {
    if (error instanceof AgentServerError && error.status === 404) return null;
    throw error;
  }
  const page = isRecord(data) ? data : {};
  const commits = (Array.isArray(page.commits) ? page.commits : []).flatMap((item) => {
    if (!isRecord(item)) return [];
    const sha = stringField(item, "sha");
    return sha
      ? [
          {
            sha,
            shortSha: stringField(item, "short_sha") || sha.slice(0, 7),
            subject: stringField(item, "subject"),
            author: stringField(item, "author"),
            timestamp: stringField(item, "timestamp"),
          },
        ]
      : [];
  });
  return { commits, hasMore: page.has_more === true };
}

export async function commitChanges(endpoint: SandboxEndpoint, root: string, sha: string): Promise<FileChange[]> {
  const data = await request<unknown>(
    endpoint.host,
    endpoint.apiKey,
    `/api/git/commits/${encodeURIComponent(sha)}/changes?path=${encodeURIComponent(root)}`,
  );
  return toChanges(data);
}

/** Both sides of a file: against the display base, or within one commit. */
export async function fileDiff(
  endpoint: SandboxEndpoint,
  absolute: string,
  commit?: string,
): Promise<FileDiff> {
  const params = new URLSearchParams({ path: absolute });
  if (commit) params.set("commit", commit);
  const data = await request<unknown>(endpoint.host, endpoint.apiKey, `/api/git/diff?${params.toString()}`);
  const diff = isRecord(data) ? data : {};
  return {
    original: typeof diff.original === "string" ? diff.original : "",
    modified: typeof diff.modified === "string" ? diff.modified : "",
  };
}
