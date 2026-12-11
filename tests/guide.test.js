const test = require("node:test");
const assert = require("node:assert/strict");
const guide = require("../src/discord/commandGuide");

function fake(n) {
	const list = [];
	const sources = ["Interface", "Character", "Misc", "Juggernauts", "Commands", "SurvivalService", "HelpService"];
	for (let i = 0; i < n; i++) {
		list.push({ name: `cmd${i}`, usage: `cmd${i} <players> [amount]`, description: "Does a thing to them for a while, quite a long description here", aliases: i % 5 ? [] : [`c${i}`], source: sources[i % sources.length], level: (i % 5) + 1, lore: i % 40 === 0 });
	}
	list.push({ name: "help", usage: "help <what you need>", description: "Ask staff for help", source: "HelpService", level: 0 });
	list.push({ name: "camerago", usage: "camerago <point>", description: "Glide", source: "Misc", level: 1 });
	list.push({ name: "surgerytest", usage: "surgerytest", description: "Studio only: open surgery", source: "SurgeryService", level: 3 });
	list.push({ name: "bad name", usage: "x", description: "x", level: 1 });
	return list;
}

test("guide: topics, ranks, limits per message", () => {
	const commands = guide.tidy(fake(320));
	assert.equal(commands.length, 322);
	assert.equal(guide.topicOf(commands.find((c) => c.name === "help")), "Everyone");
	assert.equal(guide.topicOf(commands.find((c) => c.name === "camerago")), "Camera");
	assert.equal(guide.topicOf(commands.find((c) => c.name === "cmd0")), "Lore");
	const slash = [{ name: "staff", description: "x", options: [{ type: 1, name: "profile", description: "p" }, { type: 2, name: "points", options: [{ type: 1, name: "give", description: "g" }] }] }, { name: "verify", description: "Link Roblox" }];
	const messages = guide.build(commands, slash);
	let all = "";
	for (const message of messages) {
		assert.ok(message.embeds.length <= 10);
		let size = 0;
		for (const embed of message.embeds) {
			assert.ok(embed.data.description.length <= 4096);
			size += (embed.data.title?.length ?? 0) + embed.data.description.length;
			all += `${embed.data.title}\n${embed.data.description}\n`;
		}
		assert.ok(size <= 6000);
	}
	assert.match(all, /\/staff points give/);
	assert.match(all, /Everyone/);
	assert.match(all, /Mod and up/);
	assert.doesNotMatch(all, /surgerytest/);
	// every command once
	for (const c of commands) {
		assert.ok(all.includes(`;${c.name} `) || all.includes(`;${c.name}\``), c.name);
	}
});
