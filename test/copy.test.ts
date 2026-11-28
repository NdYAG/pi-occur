import { strict as expect } from "node:assert";
import { describe, it } from "node:test";
import { AssistantMessageComponent, initTheme, UserMessageComponent } from "@earendil-works/pi-coding-agent";
import { Box, Container, Markdown, type MarkdownTheme, MouseRegion } from "@earendil-works/pi-tui";
import { extractUnitText } from "../src/copy.ts";
import { readTranscript, splitUnits } from "../src/transcript.ts";

initTheme("dark", false);

const id = (text: string) => text;
const plainMarkdownTheme: MarkdownTheme = {
	heading: id,
	link: id,
	linkUrl: id,
	code: id,
	codeBlock: id,
	codeBlockBorder: id,
	quote: id,
	quoteBorder: id,
	hr: id,
	listBullet: id,
	bold: id,
	italic: id,
	strikethrough: id,
	underline: id,
};

function unitsOf(component: Container | Box, width = 80, scope: "conversation" | "all" = "all") {
	const chat = new Container();
	chat.addChild(component);
	const blocks = readTranscript({ preamble: [], chat }, width);
	return blocks.flatMap((block) => splitUnits(block, scope));
}

function assistantWith(markdown: string, thinking?: string): AssistantMessageComponent {
	const content = [
		...(thinking ? [{ type: "thinking" as const, thinking }] : []),
		{ type: "text" as const, text: markdown },
	];
	return new AssistantMessageComponent(
		{
			role: "assistant",
			content,
			api: "anthropic-messages",
			provider: "anthropic",
			model: "test",
			usage: {
				input: 0,
				output: 0,
				cacheRead: 0,
				cacheWrite: 0,
				totalTokens: 0,
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
			},
			stopReason: "stop",
			timestamp: 0,
		},
		false,
		plainMarkdownTheme,
	);
}

describe("extractUnitText", () => {
	it("copies raw Markdown for a paragraph, table, and fenced code block with blank lines", () => {
		const table = "| Name | Value |\n| --- | --- |\n| alpha | 1 |\n| beta | 2 |";
		const code = "```ts\nconst a = 1;\n\nconst b = 2;\n```";
		const md = `# Heading\n\nIntro paragraph with **bold** and \`code\`.\n\n${table}\n\n${code}`;
		const units = unitsOf(assistantWith(md), 50);

		const byMatch = (needle: string) => {
			const unit = units.find((candidate) => candidate.text.includes(needle));
			expect.ok(unit, `expected unit containing ${needle}`);
			return extractUnitText(unit, 50);
		};

		expect.equal(byMatch("Heading"), "# Heading");
		expect.equal(byMatch("Intro paragraph"), "Intro paragraph with **bold** and `code`.");
		expect.equal(byMatch("alpha"), table);
		// Blank line inside the code block splits rendered lines into two units; both copy the full code block.
		expect.equal(byMatch("const a = 1"), code);
		expect.equal(byMatch("const b = 2"), code);
	});

	it("joins adjacent Markdown tokens when rendered without a blank line between them", () => {
		const md = "Steps:\n- first item\n- second item";
		const units = unitsOf(assistantWith(md), 60);
		expect.equal(units.length, 1);
		expect.equal(extractUnitText(units[0]!, 60), md);
	});

	it("copies raw Markdown from a UserMessageComponent (accounting for paddingY)", () => {
		const md = "First **user** paragraph.\n\n```sh\necho hi\n```";
		const user = new UserMessageComponent(md, plainMarkdownTheme);
		const units = unitsOf(user, 60);
		expect.equal(units.length, 2);
		expect.equal(extractUnitText(units[0]!, 60), "First **user** paragraph.");
		expect.equal(extractUnitText(units[1]!, 60), "```sh\necho hi\n```");
	});

	it("copies raw Markdown from thinking blocks wrapped in MouseRegion", () => {
		const units = unitsOf(assistantWith("Final answer.", "Think **deeply** about `x`."), 60, "all");
		const thinkingUnit = units.find((u) => u.text.includes("deeply"));
		expect.ok(thinkingUnit);
		expect.equal(extractUnitText(thinkingUnit, 60), "Think **deeply** about `x`.");
	});

	it("copies raw Markdown nested inside a Box with padding and a MouseRegion", () => {
		const box = new Box(2, 1);
		const inner = new Container();
		inner.addChild(new Markdown("Boxed **text**\n\n| k | v |\n| - | - |\n| a | b |", 0, 0, plainMarkdownTheme));
		box.addChild(new MouseRegion(inner, () => undefined));

		const units = unitsOf(box, 60);
		expect.equal(units.length, 2);
		expect.equal(extractUnitText(units[0]!, 60), "Boxed **text**");
		expect.equal(extractUnitText(units[1]!, 60), "| k | v |\n| - | - |\n| a | b |");
	});

	it("falls back to dedented plain lines for non-Markdown components and reference-link documents", () => {
		const nonMd = new Container();
		nonMd.addChild({ render: () => ["  line one", "    indented two"], invalidate() {} });
		const nonMdUnits = unitsOf(nonMd, 60);
		expect.equal(extractUnitText(nonMdUnits[0]!, 60), "line one\n  indented two");

		// Reference links disable Markdown's per-block cache (reuseBlocks = false); fallback must still work.
		const refMd = "See [docs][1].\n\n[1]: https://example.com";
		const refUnits = unitsOf(assistantWith(refMd), 60);
		expect.ok(extractUnitText(refUnits[0]!, 60).includes("See docs"));
	});
});
