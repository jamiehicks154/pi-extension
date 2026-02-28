import type { Theme } from "@mariozechner/pi-coding-agent";
import {
  type Component,
  CURSOR_MARKER,
  type Focusable,
  fuzzyFilter,
  Key,
  matchesKey,
  truncateToWidth,
  visibleWidth,
} from "@mariozechner/pi-tui";
import type { PaletteEntry } from "./types";

const MAX_VISIBLE = 14;

/**
 * Amp-style command palette — centered overlay with category|action|shortcut
 * columns and a gold highlight bar for the selected item.
 */
export class CommandPalette implements Component, Focusable {
  private searchText = "";
  private filtered: PaletteEntry[];
  private highlightedIndex = 0;
  private scrollOffset = 0;
  private cachedLines?: string[];
  private cachedWidth?: number;

  private _focused = false;
  get focused(): boolean {
    return this._focused;
  }
  set focused(value: boolean) {
    this._focused = value;
  }

  constructor(
    private entries: PaletteEntry[],
    private theme: Theme,
    private done: (result: PaletteEntry | null) => void,
  ) {
    this.filtered = [...entries];
  }

  // ── input ──────────────────────────────────────────────────────────────

  handleInput(data: string): void {
    if (matchesKey(data, Key.escape) || matchesKey(data, Key.ctrl("c"))) {
      this.done(null);
      return;
    }

    if (matchesKey(data, Key.enter)) {
      if (this.filtered.length > 0 && this.highlightedIndex < this.filtered.length) {
        this.done(this.filtered[this.highlightedIndex]);
      }
      return;
    }

    if (matchesKey(data, Key.up) || matchesKey(data, Key.ctrl("p"))) {
      this.highlightedIndex = Math.max(0, this.highlightedIndex - 1);
      this.ensureVisible();
      this.invalidate();
      return;
    }

    if (matchesKey(data, Key.down) || matchesKey(data, Key.ctrl("n"))) {
      this.highlightedIndex = Math.min(
        this.filtered.length - 1,
        this.highlightedIndex + 1,
      );
      this.ensureVisible();
      this.invalidate();
      return;
    }

    if (matchesKey(data, Key.backspace)) {
      if (this.searchText.length > 0) {
        this.searchText = this.searchText.slice(0, -1);
        this.applyFilter();
        this.invalidate();
      }
      return;
    }

    // printable characters → append to search (handles paste too)
    if (data.length >= 1 && !data.startsWith("\x1b") && data.charCodeAt(0) >= 32) {
      this.searchText += data;
      this.applyFilter();
      this.invalidate();
    }
  }

  // ── render ─────────────────────────────────────────────────────────────

  render(width: number): string[] {
    if (this.cachedLines && this.cachedWidth === width) {
      return this.cachedLines;
    }

    const th = this.theme;
    const maxW = Math.min(width, 86);
    const innerW = maxW - 2;
    const lines: string[] = [];

    const pad = (s: string, len: number) => {
      const vis = visibleWidth(s);
      return s + " ".repeat(Math.max(0, len - vis));
    };

    const hLine = "─".repeat(innerW);
    const row = (content: string) =>
      th.fg("border", "│") + pad(content, innerW) + th.fg("border", "│");

    // gold/amber highlight background for selected items
    const highlightPrefix = "\x1b[48;2;230;192;110m\x1b[30m";
    const highlightReset = "\x1b[39m\x1b[49m";

    const highlightRow = (content: string) =>
      th.fg("border", "│") + highlightPrefix + pad(content, innerW) + highlightReset + th.fg("border", "│");

    // ── top border ──
    lines.push(th.fg("border", `╭${hLine}╮`));

    // ── centered title ──
    const titleText = "Command Palette";
    const titleColored = th.fg("accent", th.bold(titleText));
    const titlePadLeft = Math.max(0, Math.floor((innerW - visibleWidth(titleText)) / 2));
    lines.push(row(" ".repeat(titlePadLeft) + titleColored));

    // ── search input ──
    const prompt = th.fg("dim", "> ");
    const searchDisplay = th.fg("text", this.searchText);
    const cursor = this._focused ? CURSOR_MARKER + th.fg("accent", "▏") : th.fg("dim", "▏");
    lines.push(row(" " + prompt + searchDisplay + cursor));

    lines.push(row(""));

    // ── items ──
    const categories = this.filtered.map((e) => e.category);
    const categoryWidth = Math.min(
      12,
      Math.max(4, ...categories.map((c) => visibleWidth(c))),
    );

    if (this.filtered.length === 0) {
      lines.push(row(th.fg("dim", "  no matches")));
    } else {
      const visibleEnd = Math.min(
        this.scrollOffset + MAX_VISIBLE,
        this.filtered.length,
      );

      if (this.scrollOffset > 0) {
        lines.push(row(th.fg("dim", `  ↑ ${this.scrollOffset} more`)));
      }

      for (let i = this.scrollOffset; i < visibleEnd; i++) {
        const entry = this.filtered[i];
        const isHl = i === this.highlightedIndex;

        const category = isHl
          ? entry.category.padStart(categoryWidth)
          : th.fg("dim", entry.category.padStart(categoryWidth));
        const label = isHl ? entry.label : th.fg("text", entry.label);
        const shortcut = entry.shortcut
          ? (isHl ? entry.shortcut : th.fg("accent", entry.shortcut))
          : "";
        const shortcutWidth = entry.shortcut ? visibleWidth(entry.shortcut) : 0;

        const leftContent = `${category}  ${label}`;
        const leftWidth = visibleWidth(leftContent);
        const rightPad = Math.max(1, innerW - leftWidth - shortcutWidth - 2);

        let lineContent: string;
        if (shortcut) {
          lineContent = leftContent + " ".repeat(rightPad) + shortcut;
        } else {
          lineContent = leftContent;
        }

        if (isHl) {
          lines.push(highlightRow(truncateToWidth(lineContent, innerW)));
        } else {
          lines.push(row(truncateToWidth(lineContent, innerW)));
        }
      }

      const remaining = this.filtered.length - visibleEnd;
      if (remaining > 0) {
        lines.push(row(th.fg("dim", `  ↓ ${remaining} more`)));
      }
    }

    // ── bottom border ──
    lines.push(th.fg("border", `╰${hLine}╯`));

    this.cachedLines = lines;
    this.cachedWidth = width;
    return lines;
  }

  invalidate(): void {
    this.cachedLines = undefined;
    this.cachedWidth = undefined;
  }

  // ── internals ──────────────────────────────────────────────────────────

  private applyFilter(): void {
    if (this.searchText === "") {
      this.filtered = [...this.entries];
    } else {
      this.filtered = fuzzyFilter(
        this.entries,
        this.searchText,
        (e) => `${e.label} ${e.description ?? ""} ${e.source}`,
      );
    }
    this.highlightedIndex = 0;
    this.scrollOffset = 0;
  }

  private ensureVisible(): void {
    if (this.highlightedIndex < this.scrollOffset) {
      this.scrollOffset = this.highlightedIndex;
    } else if (this.highlightedIndex >= this.scrollOffset + MAX_VISIBLE) {
      this.scrollOffset = this.highlightedIndex - MAX_VISIBLE + 1;
    }
  }
}
