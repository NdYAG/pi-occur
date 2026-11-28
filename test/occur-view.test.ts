import { strict as expect } from "node:assert";
import { describe, it } from "node:test";
import type { KeybindingsManager, Theme } from "@earendil-works/pi-coding-agent";
import { Container, type TUI } from "@earendil-works/pi-tui";
import { OccurView, type OccurViewOptions } from "../src/occur-view.ts";

// Styling is irrelevant to these tests: every theme call returns its text unchanged.
const plainTheme = new Proxy({}, { get: () => (_token: string, text?: string) => text ?? _token }) as unknown as Theme;

// Only the keys the tests press; enough of KeybindingsManager for the view.
const keys: Record<string, string> = { "tui.select.down": "\x1b[B", "tui.select.up": "\x1b[A", "app.tools.expand": "\x0f" };
const bound: Record<string, string[]> = { "app.tools.expand": ["ctrl+o"], "tui.select.cancel": ["escape", "ctrl+c"] };
const keybindings = withKeys({});

function withKeys(overrides: Record<string, string[]>): KeybindingsManager {
	const all = { ...bound, ...overrides };
	return {
		matches: (data: string, id: string) => keys[id] === data,
		getKeys: (id: string) => all[id] ?? [],
	} as unknown as KeybindingsManager;
}

function view(chatLines: string[], overrides: Partial<OccurViewOptions> = {}): OccurView {
	const chat = new Container();
	for (const line of chatLines) chat.addChild({ render: () => [line], invalidate() {} });
	return new OccurView({
		tui: { requestRender() {} } as unknown as TUI,
		theme: plainTheme,
		keybindings,
		source: { preamble: [], chat },
		contentWidth: () => 60,
		initial: { query: "", scope: "all" },
		maxRows: () => 8,
		onPreview: () => {},
		done: () => {},
		...overrides,
	});
}

describe("OccurView", () => {
	it("renders the same height whatever the match count", () => {
		const v = view([" alpha", " beta", " alpha again"]);
		const heights = ["alpha", "beta", "nothing", ""].map((query) => {
			for (const ch of query) v.handleInput(ch);
			const height = v.render(60).length;
			for (let i = 0; i < query.length; i++) v.handleInput("\x7f");
			return height;
		});
		expect.deepEqual(heights, [8, 8, 8, 8]);
	});

	it("names the scope and its current value in the footer", () => {
		const v = view([" alpha"], { initial: { query: "", scope: "conversation" } });
		expect.match(v.render(60).at(-1)!, /ctrl\+o \(scope: conversation\) · esc \(back\)/);
		v.handleInput("\x0f");
		expect.match(v.render(60).at(-1)!, /ctrl\+o \(scope: all messages\)/);
	});

	it("names the first tui.select.cancel key as the close key", () => {
		const footer = (cancel: string[]) =>
			view([" alpha"], { keybindings: withKeys({ "tui.select.cancel": cancel }) }).render(60).at(-1)!;
		expect.match(footer(["ctrl+g", "escape"]), /· ctrl\+g \(back\)/);
		expect.doesNotMatch(footer([]), /\(back\)/);
	});

	it("puts the cursor after a prefilled query, so typing appends", () => {
		let finalQuery = "";
		const v = view([" foobar"], {
			initial: { query: "foo", scope: "all" },
			done: (_selection, state) => {
				finalQuery = state.query;
			},
		});
		v.handleInput("b");
		v.handleInput("\r");
		expect.equal(finalQuery, "foob");
	});

	it("copies the selected match on copyKeys without closing or changing the query", () => {
		let copied = "";
		let closed = false;
		const v = view([" alpha first", " alpha second"], {
			initial: { query: "alpha", scope: "all" },
			copyKeys: ["alt+w"],
			onCopy: (picked) => {
				copied = picked.unit.text;
			},
			done: () => {
				closed = true;
			},
		});
		expect.match(v.render(60).at(-1)!, /alt\+w \(copy\)/);
		v.handleInput("\x1bw");
		expect.equal(copied, "alpha second");
		expect.equal(closed, false);
		expect.match(v.render(60)[1]!, /Occur: alpha/);
	});

	it("omits the copy hint when copyKeys is empty", () => {
		const v = view([" alpha"], { copyKeys: [] });
		expect.doesNotMatch(v.render(60).at(-1)!, /\(copy\)/);
	});
});
