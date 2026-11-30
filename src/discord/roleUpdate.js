const config = require("../config");

// Gives or takes the Verified and Waved roles so a member matches what RoleSync worked out.
// Verified is only ever added (unlinking is its own thing), and staff never lose Waved.
// Returns { added, removed, failed } as lists of role names.
async function applyRoles(guild, member, want, { staff = false } = {}) {
	const result = { added: [], removed: [], failed: [] };
	const role = (name) => (name ? guild.roles.cache.find((r) => r.name === name) : null);

	const change = async (name, add) => {
		const r = role(name);
		if (!r || member.roles.cache.has(r.id) === add) {
			return;
		}
		try {
			if (add) {
				await member.roles.add(r, "/update");
				result.added.push(name);
			} else {
				await member.roles.remove(r, "/update");
				result.removed.push(name);
			}
		} catch (error) {
			result.failed.push(`${name} (${error.message})`);
		}
	};

	if (want.verified) {
		await change(config.VerifiedRole, true);
	}
	if (want.waved === true) {
		await change(config.WavedRole, true);
	} else if (want.waved === false && !staff) {
		await change(config.WavedRole, false);
	}
	return result;
}

module.exports = { applyRoles };
