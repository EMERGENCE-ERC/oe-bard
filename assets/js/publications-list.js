let loadedPublications = null;

function firstValue(rows, field) {
  const row = rows.find(item => (item[field] || '').trim());
  return row ? row[field].trim() : '';
}

function matchesSupportedFilters(rows, filters) {

// Language filter: match any selected language.
if (filters.language.length > 0) {
  const matchesLanguage = rows.some(row =>
    filters.language.includes((row.language || '').trim())
  );

  if (!matchesLanguage) return false;
}

  // Date filter
  if (filters.dateFrom || filters.dateTo) {
    const date = firstValue(rows, 'publicationDate');

    // A publication without a valid year cannot match a date filter.
    if (!/^\d{4}$/.test(date)) return false;

    const year = Number(date);

    if (filters.dateFrom && year < Number(filters.dateFrom)) return false;
    if (filters.dateTo && year > Number(filters.dateTo)) return false;
  }

  // Individual filter: match any selected person in any of the three roles.
  if (filters.individual.length > 0) {
    const matchesIndividual = rows.some(row =>
      ['authorID', 'editorID', 'contributorID'].some(field =>
        filters.individual.includes((row[field] || '').trim())
      )
    );

    if (!matchesIndividual) return false;
  }

  return true;
}

function renderPublicationList() {
  if (!loadedPublications || !window.ExplorerFilters) return;

  const status = document.getElementById('publication-list-status');
  const list = document.getElementById('publication-list');
  const filters = window.ExplorerFilters.getState();

  const matches = Array.from(loadedPublications.entries()).filter(
    ([id, rows]) => matchesSupportedFilters(rows, filters)
  );

  const preview = matches.slice(0, 50);
  list.replaceChildren();

  for (const [id, rows] of preview) {
    const title = firstValue(rows, 'title') || 'Untitled publication';
    const date = firstValue(rows, 'publicationDate') || 'Date unknown';

    const item = document.createElement('li');
    item.textContent = `${title} (${date}) — ${id}`;
    list.appendChild(item);
  }

  status.textContent =
    `Showing ${preview.length} of ${matches.length} publications ` +
    'matching the supported filters. ' +
    'Currently, only date and individual filters are connected.';
}

// Update the list when applied filters change, including chip removal.
document.addEventListener('filters:change', renderPublicationList);

async function initialisePublicationList() {
  // Wait until the filter UI has had a chance to initialise.
  if (document.readyState === 'loading') {
    await new Promise(resolve => {
      document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });
  }

  const status = document.getElementById('publication-list-status');
  loadedPublications = await window.OEBardPublicationsReady;

  if (!loadedPublications) {
    status.textContent = 'Publications could not be loaded.';
    return;
  }

  if (!window.ExplorerFilters) {
    status.textContent = 'The filters could not be initialised.';
    return;
  }

  renderPublicationList();
}

initialisePublicationList();