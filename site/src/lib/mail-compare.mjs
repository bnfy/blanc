// Helpers for the Blancmail comparison chart (/mail/compare) and the
// interactive comparison preview on /mail. Data lives in
// site/src/data/mail-compare.json.

export const columnsForFilter = (data, filterId = 'all') => {
  if (!filterId || filterId === 'all') return data.columns;
  return data.columns.filter(
    (column) => column.id === 'blancmail' || column.categories.includes(filterId)
  );
};

export const competitorColumns = (data) =>
  data.columns.filter((column) => column.id !== 'blancmail');

export const sourcesForColumn = (data, columnId) =>
  data.sources.filter((source) => source.column === columnId);

export const formatIsoDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

export const displayUrl = (url) =>
  url.replace(/^https?:\/\//, '').replace(/\/$/, '');
