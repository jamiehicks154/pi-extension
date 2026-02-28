import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { buildEntries } from "./entries";
import { CommandPalette } from "./palette";
import type { PaletteEntry } from "./types";

const TRUTHY = /^(1|true|yes|on)$/i;

export default function commandPaletteExtension(pi: ExtensionAPI) {
  // default behavior keeps native Pi slash commands intact.
  // set PI_MONO_PALETTE_ON_SLASH=1 to reopen the palette with "/".
  const openOnSlash = TRUTHY.test(process.env.PI_MONO_PALETTE_ON_SLASH ?? "");

  async function openPalette(ctx: import("@mariozechner/pi-coding-agent").ExtensionContext) {
    if (!ctx.hasUI) return;

    const entries = buildEntries(pi, ctx);

    const selected = await ctx.ui.custom<PaletteEntry | null>(
      (tui, theme, _kb, done) => {
        const palette = new CommandPalette(entries, theme, done);
        return {
          render: (w: number) => palette.render(w),
          handleInput: (data: string) => {
            palette.handleInput(data);
            tui.requestRender();
          },
          invalidate: () => palette.invalidate(),
          get focused() {
            return palette.focused;
          },
          set focused(v: boolean) {
            palette.focused = v;
          },
        };
      },
      {
        overlay: true,
        overlayOptions: {
          anchor: "top-center",
          width: 86,
          minWidth: 50,
          maxHeight: "70%",
          offsetY: 2,
        },
      },
    );

    if (selected) {
      try {
        await selected.action(ctx);
      } catch (err) {
        ctx.ui.notify(`Command failed: ${err}`, "error");
      }
    }
  }

  pi.registerShortcut("ctrl+o", {
    description: "Open command palette",
    handler: async (ctx) => {
      await openPalette(ctx);
    },
  });

  if (openOnSlash) {
    // optional amp-style behavior: "/" opens the palette when editor is empty.
    pi.registerShortcut("/", {
      description: "Open command palette (slash)",
      handler: async (ctx) => {
        const editorText = ctx.ui.getEditorText?.() ?? "";
        if (editorText.trim().length === 0) {
          await openPalette(ctx);
        }
      },
    });
  }

  pi.registerCommand("palette", {
    description: "Open command palette",
    handler: async (_args, ctx) => {
      await openPalette(ctx);
    },
  });
}
