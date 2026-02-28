/**
 * image-attachments — Amp-like image attachment management.
 *
 * Shows attached images as labeled pills ("Images: [Image 1]") instead of
 * raw file paths. Provides preview overlay and image management.
 *
 * Ctrl+V to paste image from clipboard.
 * Click on [Image N] label (or press Alt+I) to manage/preview images.
 */

import type { ExtensionAPI, ExtensionContext } from "@mariozechner/pi-coding-agent";
import type { Theme } from "@mariozechner/pi-coding-agent";
import {
	type Component,
	Image,
	Key,
	matchesKey,
	truncateToWidth,
	visibleWidth,
} from "@mariozechner/pi-tui";
import type { TUI } from "@mariozechner/pi-tui";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import * as crypto from "node:crypto";
import { createRequire } from "node:module";

interface TrackedImage {
	filePath: string;
	mimeType: string;
	base64: string;
	sizeKB: number;
	label: string;
}

// Try to load the native clipboard module (same one pi uses)
const cjsRequire = createRequire(import.meta.url);
let clipboardModule: { hasImage: () => boolean; getImageBinary: () => Promise<number[]> } | null = null;
try {
	clipboardModule = cjsRequire("@mariozechner/clipboard");
} catch {
	clipboardModule = null;
}

function mimeTypeFromExt(filePath: string): string | null {
	const ext = path.extname(filePath).toLowerCase();
	const map: Record<string, string> = {
		".png": "image/png",
		".jpg": "image/jpeg",
		".jpeg": "image/jpeg",
		".gif": "image/gif",
		".webp": "image/webp",
	};
	return map[ext] || null;
}

export default function (pi: ExtensionAPI) {
	let attachedImages: TrackedImage[] = [];

	function updateWidget(ctx: ExtensionContext) {
		if (!ctx.hasUI) return;
		if (attachedImages.length === 0) {
			ctx.ui.setWidget("image-attachments", undefined);
			return;
		}

		ctx.ui.setWidget("image-attachments", (_tui, theme) => {
			return {
				render: (width: number) => {
					const labels = attachedImages.map(img =>
						theme.fg("accent", `[${img.label}]`)
					);
					const line = "  Images: " + labels.join("  ");
					return [truncateToWidth(line, width)];
				},
				invalidate: () => {},
			};
		});
	}

	async function showImagePreview(ctx: ExtensionContext, index: number) {
		const img = attachedImages[index];
		if (!img) return;

		await ctx.ui.custom<void>((_tui, theme, _kb, done) => {
			const imageComp = new Image(
				img.base64,
				img.mimeType,
				{ fallbackColor: (s: string) => theme.fg("dim", s) },
				{ maxWidthCells: 60 },
			);

			return {
				render: (width: number) => {
					const maxW = Math.min(width, 72);
					const innerW = maxW - 2;
					const hLine = "─".repeat(innerW);
					const pad = (s: string, len: number) => {
						const vis = visibleWidth(s);
						return s + " ".repeat(Math.max(0, len - vis));
					};
					const row = (content: string) =>
						theme.fg("border", "│") + pad(content, innerW) + theme.fg("border", "│");

					const lines: string[] = [];
					lines.push(theme.fg("border", `╭${hLine}╮`));

					const ext = img.mimeType.split("/")[1]?.toUpperCase() || "IMG";
					const title = ` ${theme.bold(img.label)}  ${theme.fg("dim", `${ext}, ${img.sizeKB} KB`)}`;
					lines.push(row(title));
					lines.push(row(""));

					const imageLines = imageComp.render(innerW);
					for (const imgLine of imageLines) {
						lines.push(row(imgLine));
					}

					lines.push(row(""));
					lines.push(theme.fg("border", `├${hLine}┤`));
					lines.push(row(theme.fg("dim", " esc close")));
					lines.push(theme.fg("border", `╰${hLine}╯`));
					return lines;
				},
				handleInput: (data: string) => {
					if (matchesKey(data, Key.escape) || matchesKey(data, Key.ctrl("c"))) {
						done(undefined);
					}
				},
				invalidate: () => { imageComp.invalidate(); },
			};
		}, {
			overlay: true,
			overlayOptions: {
				anchor: "center",
				width: 72,
				maxHeight: "80%",
			},
		});
	}

	async function showImageManager(ctx: ExtensionContext) {
		if (attachedImages.length === 0) return;

		type MenuItem = { label: string; action: "preview" | "remove"; index: number };
		const items: MenuItem[] = [];
		for (let i = 0; i < attachedImages.length; i++) {
			items.push({ label: `Preview ${attachedImages[i].label}`, action: "preview", index: i });
			items.push({ label: `Remove ${attachedImages[i].label}`, action: "remove", index: i });
		}

		const result = await ctx.ui.custom<MenuItem | null>((_tui, theme, _kb, done) => {
			let selectedIndex = 0;

			return {
				render: (width: number) => {
					const maxW = Math.min(width, 60);
					const innerW = maxW - 2;
					const hLine = "─".repeat(innerW);
					const pad = (s: string, len: number) => {
						const vis = visibleWidth(s);
						return s + " ".repeat(Math.max(0, len - vis));
					};
					const row = (content: string) =>
						theme.fg("border", "│") + pad(content, innerW) + theme.fg("border", "│");

					const lines: string[] = [];
					lines.push(theme.fg("border", `╭${hLine}╮`));
					lines.push(row(theme.fg("dim", " Manage Images")));
					lines.push(theme.fg("border", `├${hLine}┤`));

					for (let i = 0; i < items.length; i++) {
						const isSelected = i === selectedIndex;
						const pointer = isSelected ? theme.fg("accent", "❯ ") : "  ";
						const label = isSelected
							? theme.fg("accent", theme.bold(items[i].label))
							: theme.fg("text", items[i].label);
						lines.push(row(`${pointer}${label}`));
					}

					const isCloseSelected = selectedIndex === items.length;
					const closePointer = isCloseSelected ? theme.fg("accent", "❯ ") : "  ";
					const closeLabel = isCloseSelected
						? theme.fg("accent", theme.bold("Close"))
						: theme.fg("text", "Close");
					lines.push(row(`${closePointer}${closeLabel}`));

					lines.push(theme.fg("border", `╰${hLine}╯`));
					return lines;
				},
				handleInput: (data: string) => {
					if (matchesKey(data, Key.escape) || matchesKey(data, Key.ctrl("c"))) {
						done(null);
						return;
					}
					if (matchesKey(data, Key.up)) {
						selectedIndex = Math.max(0, selectedIndex - 1);
						_tui.requestRender();
						return;
					}
					if (matchesKey(data, Key.down)) {
						selectedIndex = Math.min(items.length, selectedIndex + 1);
						_tui.requestRender();
						return;
					}
					if (matchesKey(data, Key.enter)) {
						if (selectedIndex === items.length) {
							done(null);
						} else {
							done(items[selectedIndex]);
						}
						return;
					}
				},
				invalidate: () => {},
			};
		}, {
			overlay: true,
			overlayOptions: {
				anchor: "center",
				width: 60,
				maxHeight: "60%",
			},
		});

		if (result) {
			if (result.action === "preview") {
				await showImagePreview(ctx, result.index);
				await showImageManager(ctx);
			} else if (result.action === "remove") {
				attachedImages.splice(result.index, 1);
				for (let i = 0; i < attachedImages.length; i++) {
					attachedImages[i].label = `Image ${i + 1}`;
				}
				updateWidget(ctx);
				if (attachedImages.length > 0) {
					await showImageManager(ctx);
				}
			}
		}
	}

	// Intercept Ctrl+V to handle clipboard image paste
	pi.registerShortcut("ctrl+v", {
		description: "Paste image from clipboard",
		handler: async (ctx) => {
			if (!clipboardModule || !clipboardModule.hasImage()) return;

			try {
				const imageData = await clipboardModule.getImageBinary();
				if (!imageData || imageData.length === 0) return;

				const bytes = imageData instanceof Uint8Array ? imageData : Uint8Array.from(imageData);
				const mimeType = "image/png";
				const base64 = Buffer.from(bytes).toString("base64");

				const tmpDir = os.tmpdir();
				const fileName = `pi-clipboard-${crypto.randomUUID()}.png`;
				const filePath = path.join(tmpDir, fileName);
				fs.writeFileSync(filePath, Buffer.from(bytes));

				const sizeKB = Math.round(bytes.length / 1024);
				const label = `Image ${attachedImages.length + 1}`;
				attachedImages.push({ filePath, mimeType, base64, sizeKB, label });
				updateWidget(ctx);
			} catch {
				// Silently ignore clipboard errors
			}
		},
	});

	// Alt+I to open image manager
	pi.registerShortcut("alt+i", {
		description: "Manage attached images",
		handler: async (ctx) => {
			if (attachedImages.length > 0) {
				await showImageManager(ctx);
			}
		},
	});

	// Transform input to include attached images
	pi.on("input", async (event, ctx) => {
		if (attachedImages.length > 0) {
			const images = attachedImages.map(img => ({
				type: "image" as const,
				mimeType: img.mimeType,
				data: img.base64,
			}));

			attachedImages = [];
			updateWidget(ctx);

			return {
				action: "transform" as const,
				text: event.text,
				images,
			};
		}
		return { action: "continue" as const };
	});

	// Clear images on session switch
	pi.on("session_switch", async (_event, ctx) => {
		attachedImages = [];
		if (ctx.hasUI) updateWidget(ctx);
	});
}
