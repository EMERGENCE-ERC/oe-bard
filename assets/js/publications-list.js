let loadedPublications = null;
let currentPage = 1;
let showAllResults = false;
const publicationsPerPage = 50;

function firstValue(rows, field) {
  const row = rows.find(item => (item[field] || '').trim());
  return row ? row[field].trim() : '';
}

// Maps the format checkbox values to the values in publications.csv.
const formatValues = {
  'book': 'Book',
  'pamphlet': 'Pamphlet',
  'chapter-in-book': 'Chapter in Book',
  'article-in-periodical': 'Article in Periodical',
  'note-in-periodical': 'Note in Periodical',
  'dissertation': 'Dissertation',
  'other': 'Other'
};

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

  // Format filter: match any selected format.
  if (filters.format.length > 0) {
    const selectedFormats = filters.format.map(value => formatValues[value]);

    const matchesFormat = rows.some(row =>
      selectedFormats.includes((row.format || '').trim())
    );

    if (!matchesFormat) return false;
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

  const totalPages = Math.max(
    1,
    Math.ceil(matches.length / publicationsPerPage)
  );

  currentPage = Math.min(currentPage, totalPages);

  const startIndex = showAllResults
    ? 0
    : (currentPage - 1) * publicationsPerPage;

  const preview = showAllResults
    ? matches
    : matches.slice(startIndex, startIndex + publicationsPerPage);

  list.replaceChildren();

  for (const [id, rows] of preview) {
    const title = firstValue(rows, 'title') || 'Untitled publication';
    const date = firstValue(rows, 'publicationDate') || 'Date unknown';

    const item = document.createElement('li');
    item.textContent = `${title} (${date}) — ${id}`;
    list.appendChild(item);
  }

  const firstShown = matches.length === 0 ? 0 : startIndex + 1;
  const lastShown = startIndex + preview.length;

  status.textContent =
    `Showing ${firstShown}–${lastShown} of ${matches.length} publications ` +
    'matching the supported filters. ' +
    'Currently, date, individual, language and format filters are connected.';

  const pagination = document.getElementById('publication-pagination');
  const previousButton = document.getElementById('previous-page');
  const nextButton = document.getElementById('next-page');
  const pageIndicator = document.getElementById('page-indicator');
  const showAllButton = document.getElementById('show-all-results');

  pagination.hidden = showAllResults || totalPages <= 1;
  previousButton.disabled = currentPage === 1;
  nextButton.disabled = currentPage === totalPages;
  pageIndicator.textContent = `Page ${currentPage} of ${totalPages}`;

  // Keep the button available in show-all mode, even if a filter
  // reduces the number of results to 50 or fewer.
  showAllButton.hidden = !showAllResults && matches.length <= publicationsPerPage;
  showAllButton.textContent = showAllResults
    ? 'Show 50 per page'
    : 'Show all results';
}

// Update the list when applied filters change, including chip removal.
document.addEventListener('filters:change', () => {
  currentPage = 1;
  renderPublicationList();
});

document.getElementById('previous-page').addEventListener('click', () => {
  if (currentPage > 1) {
    currentPage--;
    renderPublicationList();
  }
});

document.getElementById('next-page').addEventListener('click', () => {
  currentPage++;
  renderPublicationList();
});

document.getElementById('show-all-results').addEventListener('click', () => {
  showAllResults = !showAllResults;
  currentPage = 1;
  renderPublicationList();
});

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