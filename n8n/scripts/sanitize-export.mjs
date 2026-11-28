#!/usr/bin/env node
// Turns a raw n8n workflow (UI export or MCP get_workflow_details result) into a
// repo-safe import file: credential ids and instance metadata removed, personal
// config replaced with placeholders. Fails if any e-mail address is left.
//
// Usage: node n8n/scripts/sanitize-export.mjs <raw.json> <out.json>

import fs from "node:fs";

const PLACEHOLDERS = {
  alert_to: "owner@example.com",
  approver_email: "approver@example.com",
  test_recipient: "",
  handbook_file_id: "REPLACE_WITH_DRIVE_FILE_ID",
};
const ALLOWED_EMAIL_DOMAINS = ["example.com"];

function readWorkflow(path) {
  const raw = JSON.parse(fs.readFileSync(path, "utf8"));
  const wf = raw.workflow ?? raw;
  // MCP results carry the published version separately when the draft differs: export what runs.
  const active = wf.activeVersion;
  if (active?.nodes && active.sameAsDraft === false) {
    return { ...wf, nodes: active.nodes, connections: active.connections };
  }
  return wf;
}

function stripCredentialIds(node) {
  if (!node.credentials) return node;
  const credentials = Object.fromEntries(
    Object.entries(node.credentials).map(([type, cred]) => [type, { name: cred.name }]),
  );
  return { ...node, credentials };
}

function replacePlaceholders(node) {
  const assignments = node.parameters?.assignments?.assignments;
  if (!Array.isArray(assignments)) return node;
  for (const assignment of assignments) {
    if (assignment.name in PLACEHOLDERS) assignment.value = PLACEHOLDERS[assignment.name];
  }
  return node;
}

function replaceDriveFileIds(node, fileIds) {
  let text = JSON.stringify(node);
  for (const id of fileIds) text = text.split(id).join(PLACEHOLDERS.handbook_file_id);
  return JSON.parse(text);
}

function findDriveFileIds(nodes) {
  const ids = new Set();
  for (const node of nodes) {
    for (const a of node.parameters?.assignments?.assignments ?? []) {
      if (a.name === "handbook_file_id" && a.value !== PLACEHOLDERS.handbook_file_id) ids.add(a.value);
    }
  }
  return ids;
}

function assertNoEmails(text) {
  const leaked = (text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? []).filter(
    (email) => !ALLOWED_EMAIL_DOMAINS.some((d) => email.toLowerCase().endsWith("@" + d)),
  );
  if (leaked.length) throw new Error(`Unexpected e-mail addresses: ${[...new Set(leaked)].join(", ")}`);
}

function sanitize(wf) {
  const driveIds = findDriveFileIds(wf.nodes);
  const nodes = wf.nodes.map((node) =>
    replaceDriveFileIds(replacePlaceholders(stripCredentialIds(structuredClone(node))), driveIds),
  );
  const { availableInMCP, ...settings } = wf.settings ?? {};
  return {
    name: wf.name,
    description: wf.description ?? "",
    nodes,
    connections: wf.connections,
    settings,
    pinData: {},
    tags: wf.tags ?? [],
  };
}

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error("Usage: node sanitize-export.mjs <raw.json> <out.json>");
  process.exit(1);
}
const text = JSON.stringify(sanitize(readWorkflow(input)), null, 2) + "\n";
assertNoEmails(text);
fs.writeFileSync(output, text);
console.log(`${output}: ok`);
