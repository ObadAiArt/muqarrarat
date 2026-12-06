export function isAssignedEpisode(item, episode) {
  return Number.isSafeInteger(episode) && episode >= 1 && episode <= item.total &&
    !item.excludedEpisodes?.includes(episode);
}

export function assignedEpisodes(item) {
  return Array.from({length: item.total}, (_, index) => index + 1)
    .filter(episode => isAssignedEpisode(item, episode));
}

export function requiredTotal(item) {
  return item.total - (item.excludedEpisodes?.length || 0);
}

export function parseEpisodeExclusions(value, total) {
  if (!value.trim()) return [];
  const entries = value.trim().split(/[\s,،;؛]+/);
  const episodes = [...new Set(entries.map(Number))].sort((a, b) => a - b);
  if (entries.some(entry => !/^[0-9]+$/.test(entry)) || episodes.length >= total ||
      episodes.some(episode => !isAssignedEpisode({total}, episode))) {
    throw Object.assign(new Error('Invalid episode exclusions'), {code: 'invalid_episode_exclusions'});
  }
  return episodes;
}
