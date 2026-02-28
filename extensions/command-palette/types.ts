import type { ExtensionContext } from "@mariozechner/pi-coding-agent";

export interface PaletteEntry {
  id: string;
  category: string;
  label: string;
  description?: string;
  source: "extension" | "prompt" | "skill" | "builtin";
  shortcut?: string;
  action: (ctx: ExtensionContext) => void | Promise<void>;
}
