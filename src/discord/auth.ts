import type { Guild } from 'discord.js';

export async function isAuthorized(
  guild: Guild,
  userId: string,
  allowedRoles: string[],
): Promise<boolean> {
  try {
    const member = await guild.members.fetch(userId);
    if (allowedRoles.length === 0) return true;
    return allowedRoles.some(roleId => member.roles.cache.has(roleId));
  } catch {
    return false;
  }
}
