// Keep source links pinned to the builds reviewed for the chart. Download
// manifests move on independently. The website tests match each of these
// links to the published beta release history.
const platforms = { mac: 'Mac', windows: 'Windows', linux: 'Linux' };

export function comparedBuilds(checkedAgainst) {
  return Object.entries(checkedAgainst).map(([platform, tag]) => ({
    name: platforms[platform],
    version: tag.replace(/^chromium-beta-(?:linux-|windows-)?/, ''),
    url: 'https://github.com/bnfy/blanc/releases/tag/' + tag,
  }));
}
