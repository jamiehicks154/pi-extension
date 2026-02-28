import type { ExtensionAPI, ExtensionContext } from "@mariozechner/pi-coding-agent";
import type { PaletteEntry } from "./types";

/** Known keyboard shortcut mappings for commands */
const SHORTCUT_MAP: Record<string, string> = {
  "help": "Ctrl o",
  "paste-image": "Ctrl v",
  "paste-image-from-clipboard": "Ctrl v",
  "open-editor": "Ctrl g",
  "toggle-thinking": "Ctrl s",
  "prompt-history": "Ctrl r",
  "model": "Ctrl p",
};

const DISPLAY_OVERRIDES: Record<string, { category: string; label: string }> = {
  help: { category: "amp", label: "help" },
  "toggle-thinking": { category: "mode", label: "toggle" },
  model: { category: "mode", label: "set" },
  "open-editor": { category: "prompt", label: "open in editor" },
  "paste-image": { category: "prompt", label: "paste image from clipboard" },
  "paste-image-from-clipboard": { category: "prompt", label: "paste image from clipboard" },
  "prompt-history": { category: "prompt", label: "history" },
};

function humanize(command: string): string {
  return command.replace(/[-_]+/g, " ");
}

function parseDisplay(command: string, source: PaletteEntry["source"]): { category: string; label: string } {
  const override = DISPLAY_OVERRIDES[command];
  if (override) return override;

  const parts = command.trim().split(/\s+/).filter(Boolean);
  if (parts.length > 1) {
    return {
      category: parts[0].toLowerCase(),
      label: parts.slice(1).join(" "),
    };
  }

  if (source === "prompt") return { category: "prompt", label: humanize(command) };
  if (source === "skill") return { category: "skill", label: humanize(command) };
  if (source === "extension") return { category: "amp", label: humanize(command) };
  return { category: "amp", label: humanize(command) };
}

/**
 * Builds the flat list of palette entries from all available command sources.
 * Called each time the palette opens so it reflects current state.
 */
export function buildEntries(
  pi: ExtensionAPI,
  _ctx: ExtensionContext,
): PaletteEntry[] {
  const entries: PaletteEntry[] = [];
  const commands = pi.getCommands();

  for (const cmd of commands) {
    // skip the palette's own command to avoid recursion
    if (cmd.name === "palette") continue;

    const source: PaletteEntry["source"] = cmd.source === "extension"
      ? "extension"
      : cmd.source === "skill"
        ? "skill"
        : cmd.source === "prompt"
          ? "prompt"
          : "builtin";

    const display = parseDisplay(cmd.name, source);

    entries.push({
      id: cmd.name,
      category: display.category,
      label: display.label,
      description: cmd.description,
      source,
      shortcut: SHORTCUT_MAP[cmd.name],
      action: (_ctx) => {
        pi.sendUserMessage(`/${cmd.name}`);
      },
    });
  }

  // sort: prompt first (most frequently used), then extension, skill, builtin.
  const sourceOrder = { prompt: 0, extension: 1, skill: 2, builtin: 3 };
  entries.sort((a, b) => {
    const so = sourceOrder[a.source as keyof typeof sourceOrder] - sourceOrder[b.source as keyof typeof sourceOrder];
    if (so !== 0) return so;
    const co = a.category.localeCompare(b.category);
    if (co !== 0) return co;
    return a.label.localeCompare(b.label);
  });

  return entries;
}
