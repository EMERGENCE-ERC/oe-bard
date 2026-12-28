let loadedPublications = null;
let individualNames = new Map();
let currentPage = 1;
let showAllResults = false;
const publicationsPerPage = 50;

function firstValue(rows, field) {
  const row = rows.find(item => (item[field] || '').trim());
  return row ? row[field].trim() : '';
}

// Get distinct IDs in their first-appearance order for a role.
function idsForRole(rows, field) {
  const ids = new Set();

  for (const row of rows) {
    const id = (row[field] || '').trim();
    if (id) ids.add(id);
  }

  return Array.from(ids);
}

// Convert "Surname, Given Names" to "G. N. Surname" for the bibliography.
// Names that do not follow this pattern are left unchanged.
function bibliographyName(name) {
  const parts = name.split(',');
  if (parts.length !== 2) return name;

  const surname = parts[0].trim();
  const givenNames = parts[1].trim();
  if (!surname || !givenNames) return name;

  const initials = givenNames.split(/\s+/).map(part => {
    // Retain all initials if they are already written together, e.g. C.B.
    if (/^(?:\p{L}\.){2,}$/u.test(part)) {
      return Array.from(part.matchAll(/\p{L}/gu), match =>
        `${match[0].toUpperCase()}.`
      ).join(' ');
    }

    // Preserve a hyphen between the initials of a hyphenated given name.
    return part.split('-').map(segment => {
      const match = segment.match(/^\p{L}/u);
      return match ? `${match[0].toUpperCase()}.` : segment;
    }).join('-');
  }).join(' ');

  return `${initials} ${surname}`;
}

function namesForIds(ids) {
  return ids.map(id => {
    const name = individualNames.get(id);
    return name ? bibliographyName(name) : `[${id}]`;
  });
}

// Join names with an ampersand before the final name.
function joinNames(names) {
  if (names.length <= 1) return names[0] || '';
  if (names.length === 2) return names.join(' & ');

  return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

// Test whether two roles contain exactly the same individual IDs.
function sameIndividuals(firstIds, secondIds) {
  return firstIds.length === secondIds.length &&
    firstIds.every(id => secondIds.includes(id));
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

  // Match any selected person in any supported role.
  // translatorID will be used when that field is present in the export.
  if (filters.individual.length > 0) {
    const matchesIndividual = rows.some(row =>
      ['authorID', 'editorID', 'translatorID', 'contributorID'].some(field =>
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

function appendText(element, text) {
  element.appendChild(document.createTextNode(text));
}

// Produce the agreed author/editor/translator text around a title.
// Unspecified combinations use explicit role labels for now.
function referenceCredits(rows) {
  const authorIds = idsForRole(rows, 'authorID');
  const editorIds = idsForRole(rows, 'editorID');
  const translatorIds = idsForRole(rows, 'translatorID');

  const authors = joinNames(namesForIds(authorIds));
  const editors = joinNames(namesForIds(editorIds));
  const translators = joinNames(namesForIds(translatorIds));

  let beforeTitle = '';
  let afterTitle = '';

  if (authors && !editors && !translators) {
    beforeTitle = `${authors}, `;
  } else if (!authors && editors && !translators) {
    const label = editorIds.length === 1 ? 'ed.' : 'eds.';
    beforeTitle = `${editors} (${label}), `;
  } else if (!authors && !editors && translators) {
    beforeTitle = `${translators} (trans.), `;
  } else if (authors && editors && !translators) {
    beforeTitle = `${authors}, `;
    afterTitle = `, ed. ${editors}`;
  } else if (authors && !editors && translators) {
    beforeTitle = `${authors}, `;
    afterTitle = `, trans. ${translators}`;
  } else if (
    !authors && editors && translators &&
    sameIndividuals(editorIds, translatorIds)
  ) {
    const label = editorIds.length === 1 ? 'ed. and trans.' : 'eds. and trans.';
    beforeTitle = `${editors} (${label}), `;
  } else if (authors || editors || translators) {
    // Provisional fallback for combinations whose punctuation has not yet
    // been agreed. No contributor role is included at this stage.
    const roles = [];
    if (authors) roles.push(`Authors: ${authors}`);
    if (editors) roles.push(`Editors: ${editors}`);
    if (translators) roles.push(`Translators: ${translators}`);
    beforeTitle = `${roles.join('; ')}; `;
  }

  return { beforeTitle, afterTitle };
}

function appendBookReference(item, rows) {
  const { beforeTitle, afterTitle } = referenceCredits(rows);
  const title = firstValue(rows, 'title') || 'Untitled publication';
  const date = firstValue(rows, 'publicationDate') || 'Date unknown';

  appendText(item, beforeTitle);

  const titleElement = document.createElement('em');
  titleElement.textContent = title;
  item.appendChild(titleElement);

  appendText(item, `${afterTitle} (${date})`);
}

function appendPeriodicalReference(item, rows) {
  const { beforeTitle, afterTitle } = referenceCredits(rows);
  const title = firstValue(rows, 'title') || 'Untitled publication';
  const periodical = firstValue(rows, 'isInPeriodical');
  const volume = firstValue(rows, 'isInPeriodicalVolume');
  const date = firstValue(rows, 'publicationDate') || 'Date unknown';
  const pages = firstValue(rows, 'pages');

  appendText(item, `${beforeTitle}‘${title}’${afterTitle}`);

  if (periodical) {
    appendText(item, ', ');
    const periodicalElement = document.createElement('em');
    periodicalElement.textContent = periodical;
    item.appendChild(periodicalElement);
  }

  if (volume) {
    // When the periodical is missing, identify the number as a volume.
    appendText(item, periodical ? ` ${volume}` : `, vol. ${volume}`);
  }

  appendText(item, ` (${date})`);

  if (pages) {
    appendText(item, `: ${pages}`);
  }

  // Avoid adding a second full stop if the pages already end in one.
  if (!pages.endsWith('.')) appendText(item, '.');
}

function appendChapterReference(item, rows) {
  const { beforeTitle, afterTitle } = referenceCredits(rows);
  const title = firstValue(rows, 'title') || 'Untitled publication';
  const bookId = firstValue(rows, 'isInBook');
  const pages = firstValue(rows, 'pages');

  appendText(item, `${beforeTitle}‘${title}’${afterTitle}, in: `);

  // Search the complete export, not just the filtered results.
  const bookRows = bookId ? loadedPublications.get(bookId) : null;

  if (!bookId) {
    appendText(item, '[book not specified]');
  } else if (!bookRows) {
    appendText(item, `[book ${bookId} not in export]`);
  } else {
    const bookAuthors = joinNames(
      namesForIds(idsForRole(bookRows, 'authorID'))
    );

    const bookEditors = joinNames(
      namesForIds(idsForRole(bookRows, 'editorID'))
    );

    const bookTitle = firstValue(bookRows, 'title') || 'Untitled book';
    const bookDate = firstValue(bookRows, 'publicationDate') || 'Date unknown';

    if (bookAuthors) {
      appendText(item, `${bookAuthors}, `);
    }

    const bookTitleElement = document.createElement('em');
    bookTitleElement.textContent = bookTitle;
    item.appendChild(bookTitleElement);

    if (bookEditors) {
      appendText(item, `, ed. ${bookEditors}`);
    }

    appendText(item, ` (${bookDate})`);
  }

if (pages) {
  const pageLabel = /[-–—]/.test(pages) ? 'pp.' : 'p.';
  appendText(item, `, ${pageLabel} ${pages}`);
}

if (!pages.endsWith('.')) {
  appendText(item, '.');
}
}

function createPublicationItem(id, rows) {
  const item = document.createElement('li');

  // Keep the publication ID at the start as a small, bold label.
  const idLabel = document.createElement('span');
  idLabel.textContent = id;
  idLabel.style.fontSize = '0.8em';
  idLabel.style.fontWeight = 'bold';
  idLabel.style.verticalAlign = 'middle';
  idLabel.style.marginRight = '0.5em';
  item.appendChild(idLabel);

  const format = firstValue(rows, 'format');

    if (format === 'Book' || format === 'Other') { {
    appendBookReference(item, rows);
  } else if (
    format === 'Article in Periodical' ||
    format === 'Note in Periodical'
  ) {
    appendPeriodicalReference(item, rows);
  } else if (format === 'Chapter in Book') {
    appendChapterReference(item, rows);
  } else {
    // Other formats retain the simple preview until their formatting is added.
    const title = firstValue(rows, 'title') || 'Untitled publication';
    const date = firstValue(rows, 'publicationDate') || 'Date unknown';
    appendText(item, `${title} (${date})`);
  }

  return item;
}

const surnameCollator = new Intl.Collator(undefined, {
  sensitivity: 'base',
  numeric: true
});

function surnameForSorting(rows) {
  // Use the first person in the first available role.
  const id =
    idsForRole(rows, 'authorID')[0] ||
    idsForRole(rows, 'editorID')[0] ||
    idsForRole(rows, 'translatorID')[0];

  if (!id) return '';

  const name = individualNames.get(id);
  if (!name) return '';

  // Names normally have the form "Surname, Given Names".
  return name.split(',')[0].trim();
}

function sortPublications(publications, sortBy) {
  if (sortBy === 'export') return;

  const isDateSort = sortBy.startsWith('date-');
  const descending = sortBy.endsWith('-desc');

  publications.sort(([, firstRows], [, secondRows]) => {
    let first;
    let second;

    if (isDateSort) {
      const firstDate = firstValue(firstRows, 'publicationDate');
      const secondDate = firstValue(secondRows, 'publicationDate');

      first = /^\d{4}$/.test(firstDate) ? Number(firstDate) : null;
      second = /^\d{4}$/.test(secondDate) ? Number(secondDate) : null;
    } else {
      first = surnameForSorting(firstRows) || null;
      second = surnameForSorting(secondRows) || null;
    }

    // Keep missing values at the end in either direction.
    if (first === null && second === null) return 0;
    if (first === null) return 1;
    if (second === null) return -1;

    const comparison = isDateSort
      ? first - second
      : surnameCollator.compare(first, second);

    // For the same surname, sort by year from old to new.
    if (!isDateSort && comparison === 0) {
      const firstDate = firstValue(firstRows, 'publicationDate');
      const secondDate = firstValue(secondRows, 'publicationDate');

      const firstYear = /^\d{4}$/.test(firstDate) ? Number(firstDate) : null;
      const secondYear = /^\d{4}$/.test(secondDate) ? Number(secondDate) : null;

      if (firstYear === null && secondYear === null) return 0;
      if (firstYear === null) return 1;
      if (secondYear === null) return -1;

      return firstYear - secondYear;
    }

    return descending ? -comparison : comparison;
  });
}

function renderPublicationList() {
  if (!loadedPublications || !window.ExplorerFilters) return;

  const status = document.getElementById('publication-list-status');
  const list = document.getElementById('publication-list');
  const filters = window.ExplorerFilters.getState();

  const matches = Array.from(loadedPublications.entries()).filter(
    ([id, rows]) => matchesSupportedFilters(rows, filters)
  );

  const sortBy = document.getElementById('publication-sort').value;
  sortPublications(matches, sortBy);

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
    list.appendChild(createPublicationItem(id, rows));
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

document.getElementById('publication-sort').addEventListener('change', () => {
  currentPage = 1;
  renderPublicationList();
});

async function initialisePublicationList() {
  // Wait until the filter UI has had a chance to initialise and expose
  // its shared individuals promise.
  if (document.readyState === 'loading') {
    await new Promise(resolve => {
      document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });
  }

  const status = document.getElementById('publication-list-status');

  try {
    loadedPublications = await window.OEBardPublicationsReady;
  } catch (error) {
    console.error('Could not load publications:', error);
    status.textContent = 'Publications could not be loaded.';
    return;
  }

  if (!loadedPublications) {
    status.textContent = 'Publications could not be loaded.';
    return;
  }

  if (!window.ExplorerFilters) {
    status.textContent = 'The filters could not be initialised.';
    return;
  }

  try {
    const individuals = await window.OEBardIndividualsReady;

    if (Array.isArray(individuals)) {
      individualNames = new Map(
        individuals.map(individual => [individual.id, individual.name])
      );
    } else {
      console.warn('Individual names are unavailable; IDs will be shown instead.');
    }
  } catch (error) {
    console.warn('Could not load individual names; IDs will be shown instead.', error);
  }

  renderPublicationList();
}

initialisePublicationList();