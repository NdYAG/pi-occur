// Extracts the raw source text for a selected transcript unit: raw Markdown tokens for Markdown components,
// falling back to dedented plain lines for non-Markdown components (tools, bash, notices).

import { Box, type Component, Container, Markdown, MouseRegion } from "@earendil-works/pi-tui";
import type { TranscriptUnit } from "./transcript.ts";

interface MarkdownHit {
	markdown: Markdown;
	/** Render width passed to this Markdown component (accounts for enclosing Box padding). */
	width: number;
	/** First line of this Markdown component within the top-level chat component. */
	startLine: number;
}

interface MarkdownToken {
	type: string;
	raw: string;
}

interface MarkdownBlock {
	lines: readonly string[];
}

interface MarkdownInternals {
	paddingY?: unknown;
	cachedTokens?: WeakRef<{ source: string; tokens: readonly MarkdownToken[] }>;
	blocks?: WeakRef<Map<string, MarkdownBlock>>;
}

interface BoxInternals {
	paddingX?: unknown;
	paddingY?: unknown;
}

interface MouseRegionInternals {
	child?: unknown;
}

/**
 * Returns the text to copy for `unit`: the raw Markdown source of the top-level block(s) overlapping the unit
 * when the unit sits inside a pi-tui Markdown component, otherwise the unit's rendered lines with common
 * leading padding stripped.
 */
export function extractUnitText(unit: TranscriptUnit, width: number): string {
	const firstLine = unit.spans[0]?.line;
	const lastLine = unit.spans.at(-1)?.line;
	if (firstLine === undefined || lastLine === undefined) return unit.text;

	const hit = findMarkdown(unit.block.component, firstLine, lastLine, width, 0);
	if (hit) {
		const raw = extractMarkdownTokens(hit.markdown, hit.width, firstLine - hit.startLine, lastLine - hit.startLine);
		if (raw !== undefined) return raw;
	}
	return plainUnitLines(unit);
}

/**
 * Walks a chat component's Container/Box/MouseRegion tree to find the Markdown component covering
 * [firstLine, lastLine]. Reads private padding/child fields of pi-tui's Box and MouseRegion at the trust
 * boundary and checks their types before using them.
 */
function findMarkdown(
	component: Component,
	firstLine: number,
	lastLine: number,
	width: number,
	offset: number,
): MarkdownHit | undefined {
	if (component instanceof Markdown) {
		const height = component.render(width).length;
		if (firstLine >= offset && lastLine < offset + height) {
			return { markdown: component, width, startLine: offset };
		}
		return undefined;
	}

	if (component instanceof Container) {
		let line = offset;
		for (const child of component.children) {
			const height = child.render(width).length;
			if (firstLine >= line && lastLine < line + height) {
				return findMarkdown(child, firstLine, lastLine, width, line);
			}
			line += height;
		}
		return undefined;
	}

	if (component instanceof Box) {
		const internals = component as unknown as BoxInternals;
		const paddingX = typeof internals.paddingX === "number" ? internals.paddingX : 0;
		const paddingY = typeof internals.paddingY === "number" ? internals.paddingY : 0;
		const contentWidth = Math.max(1, width - paddingX * 2);
		let line = offset + paddingY;
		for (const child of component.children) {
			const height = child.render(contentWidth).length;
			if (firstLine >= line && lastLine < line + height) {
				return findMarkdown(child, firstLine, lastLine, contentWidth, line);
			}
			line += height;
		}
		return undefined;
	}

	if (component instanceof MouseRegion) {
		const child = (component as unknown as MouseRegionInternals).child;
		if (isComponent(child)) {
			return findMarkdown(child, firstLine, lastLine, width, offset);
		}
		return undefined;
	}

	return undefined;
}

/**
 * Maps [relStart, relEnd] (inclusive line indices within `markdown`) back to the raw Markdown of the
 * overlapping top-level tokens using pi-tui Markdown's cached token list and per-block rendered lines.
 * Returns undefined if the internal cache shape does not match or line counts do not add up.
 */
function extractMarkdownTokens(
	markdown: Markdown,
	width: number,
	relStart: number,
	relEnd: number,
): string | undefined {
	const internals = markdown as unknown as MarkdownInternals;
	let rendered = markdown.render(width);
	let cachedTokens = internals.cachedTokens?.deref();
	let blocks = internals.blocks?.deref();
	if (!cachedTokens || !blocks) {
		// WeakRefs may have been collected since the last render; re-render this single component once on copy.
		markdown.invalidate();
		rendered = markdown.render(width);
		cachedTokens = internals.cachedTokens?.deref();
		blocks = internals.blocks?.deref();
	}
	if (!cachedTokens || !blocks || !Array.isArray(cachedTokens.tokens) || !(blocks instanceof Map)) {
		return undefined;
	}

	const paddingY = typeof internals.paddingY === "number" ? internals.paddingY : 0;
	let line = paddingY;
	const spans: Array<{ token: MarkdownToken; start: number; end: number }> = [];
	for (const token of cachedTokens.tokens) {
		if (typeof token?.type !== "string" || typeof token.raw !== "string") return undefined;
		const block = blocks.get(token.raw);
		if (!block || !Array.isArray(block.lines)) return undefined;
		const start = line;
		const end = line + block.lines.length;
		spans.push({ token, start, end });
		line = end;
	}
	// Verify every rendered line is accounted for; catches reference links (reuseBlocks = false) and
	// duplicate identical tokens whose spacing differed.
	if (line + paddingY !== rendered.length) return undefined;

	let firstHit = -1;
	let lastHit = -1;
	for (let i = 0; i < spans.length; i++) {
		const { token, start, end } = spans[i]!;
		if (token.type === "space") continue;
		if (start <= relEnd && end > relStart) {
			if (firstHit === -1) firstHit = i;
			lastHit = i;
		}
	}
	if (firstHit === -1) return undefined;

	let raw = "";
	for (let i = firstHit; i <= lastHit; i++) raw += spans[i]!.token.raw;
	return raw.replace(/^\n+|\n+$/g, "");
}

/** Unit's rendered plain lines with their shared leading padding removed. */
function plainUnitLines(unit: TranscriptUnit): string {
	const lines = unit.spans.map((span) => unit.block.lines[span.line] ?? "");
	let margin = Number.POSITIVE_INFINITY;
	for (const line of lines) {
		const lead = line.length - line.trimStart().length;
		if (lead < margin) margin = lead;
	}
	const indent = Number.isFinite(margin) ? margin : 0;
	return lines.map((line) => line.slice(indent)).join("\n");
}

function isComponent(value: unknown): value is Component {
	return typeof value === "object" && value !== null && typeof (value as Partial<Component>).render === "function";
}
