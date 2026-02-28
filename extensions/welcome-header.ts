/**
 * welcome-header — custom ASCII art header for pi mono, shown at startup.
 *
 * displays a π symbol in ASCII art alongside welcome text, centered in the
 * terminal. hides itself once the user sends the first message.
 */

import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import type { Theme } from "@mariozechner/pi-coding-agent";
import type { TUI, Component } from "@mariozechner/pi-tui";

// Skull braille art
const SKULL_ART = [
	"⠀⠀⠀⠀⠀⠀⠀⠀⠸⣶⣦⡄⡀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀",
	"⠀⠀⢀⣀⡀⣀⡀⢀⠀⢹⣿⣿⣆⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀",
	"⠀⠀⠀⠙⠻⣿⣿⣷⣄⠨⣿⣿⣿⡌⡀⠀⠀⠀⠀⠀⠀⠀⠀",
	"⠀⠀⠀⠀⠀⠘⣿⣽⣿⣷⣿⣿⣿⣿⣿⣶⣦⠀⠀⠀⠀⠀⠀",
	"⠀⣠⣴⣾⣟⣮⣝⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⡇⠀⠀⠀⠀⠀",
	"⠈⠉⠙⠻⢿⣿⣿⣿⣿⣿⣿⠟⡹⣿⡿⢿⣿⣿⣬⣶⣶⡶⠦",
	"⠀⠀⠀⣀⣢⣙⣻⢿⣿⣯⣿⠌⢸⣿⠕⢹⣿⣿⡿⣛⣥⣀⣀",
	"⠀⠀⠀⠈⠉⠛⠿⡏⣿⡏⠿⢄⣜⣡⠞⠛⡽⣸⡿⣟⡋⠉⠀",
	"⠀⠀⠀⠀⠀⠀⠰⠾⠿⣻⠁⠀⡄⠀⠀⠰⠾⠿⠛⠓⠀⠀⠀",
	"⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠐⡀⠒⠀⢀⠁⠀⠀⠀⠀⠀⠀⠀",
	"⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠉⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀",
];

/**
 * EmptyHeader — renders no lines after welcome is dismissed.
 * This removes extra blank space so the editor doesn't shift/scroll.
 */
class EmptyHeader {
	invalidate(): void {}
	render(_width: number): string[] {
		return [];
	}
}

class WelcomeHeader {
	private tui: TUI;
	private theme: Theme;
	private cachedLines: string[] = [];
	private cachedWidth = 0;

	constructor(tui: TUI, theme: Theme) {
		this.tui = tui;
		this.theme = theme;
	}

	invalidate(): void {
		this.cachedWidth = 0;
	}

	render(width: number): string[] {
		if (width === this.cachedWidth && this.cachedLines.length > 0) {
			return this.cachedLines;
		}

		const t = this.theme as any;
		const lines: string[] = [];

		const termRows = this.tui.terminal?.rows ?? 40;
		// reserve space for: footer (2 lines) + editor (2 lines)
		const chromeHeight = 4;
		const totalLines = termRows - chromeHeight;

		// welcome text lines aligned to middle of art
		const textLines: string[] = [
			"",
			"",
			"",
			(t.fg ? t.fg("accent", "Welcome") : "Welcome") + " to " + (t.bold ? t.bold("π mono") : "π mono"),
			"",
			"Ctrl+O for " + (t.fg ? t.fg("accent", "help") : "help"),
		];

		// art is 18 braille chars wide
		const artVisibleWidth = 18;
		const gap = 6;
		const textBlockWidth = 40;
		const totalContentWidth = artVisibleWidth + gap + textBlockWidth;
		const contentHeight = Math.max(SKULL_ART.length, textLines.length);

		// vertically center the content block
		const topPad = Math.max(0, Math.floor((totalLines - contentHeight) / 2));
		const bottomPad = Math.max(0, totalLines - topPad - contentHeight);

		for (let i = 0; i < topPad; i++) {
			lines.push("");
		}

		// center the entire art+text block horizontally
		const leftPad = Math.max(2, Math.floor((width - totalContentWidth) / 2));

		for (let i = 0; i < contentHeight; i++) {
			const artLine = i < SKULL_ART.length ? SKULL_ART[i] : " ".repeat(artVisibleWidth);
			const textLine = i < textLines.length ? textLines[i] : "";

			let coloredArt: string;
			try {
				coloredArt = t.fg("success", artLine);
			} catch {
				coloredArt = `\x1b[32m${artLine}\x1b[0m`;
			}

			lines.push(" ".repeat(leftPad) + coloredArt + " ".repeat(gap) + textLine);
		}

		for (let i = 0; i < bottomPad; i++) {
			lines.push("");
		}

		this.cachedLines = lines;
		this.cachedWidth = width;
		return lines;
	}
}

export default function (pi: ExtensionAPI) {
	let headerSet = false;
	let cleared = false;

	pi.on("session_start", async (_event, ctx) => {
	  if (!ctx.hasUI) return;

	  // Clear the screen to hide shell prompt/status bar (like Amp's full-screen look)
	  process.stdout.write("\x1b[2J\x1b[H");

		// show skill count in the editor border (like Amp's "2 skills" label)
		const commands = pi.getCommands();
		const skillCount = commands.filter((c) => c.source === "skill").length;
		if (skillCount > 0) {
			pi.events.emit("editor:set-label", {
				key: "skills",
				text: `${skillCount} skill${skillCount !== 1 ? "s" : ""}`,
				position: "top",
				align: "right",
			});
		}

		ctx.ui.setHeader((tui, theme) => {
			headerSet = true;
			return new WelcomeHeader(tui, theme as any);
		});
	});

	// remove welcome header once user sends first message
	pi.on("input", async (_event, ctx) => {
		if (headerSet && !cleared && ctx.hasUI) {
			cleared = true;
			ctx.ui.setHeader(() => new EmptyHeader());
		}
	});

	// reset on session switch
	pi.on("session_switch", async (_event, ctx) => {
		headerSet = false;
		cleared = false;
	});
}
