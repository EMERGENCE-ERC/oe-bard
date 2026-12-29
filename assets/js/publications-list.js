/* Shared data and display settings. */
let loadedPublications = null;
let individualNames = new Map();
let currentPage = 1;
let showAllResults = false;
const publicationsPerPage = 50;

/* Read the first non-empty value from a publication's rows. */
function firstValue(rows, field) {
  const row = rows.find(item => (item[field] || '').trim());
  return row ? row[field].trim() : '';
}

/* Collect distinct individual IDs in first-appearance order; this determines order in bibliography format. */
function idsForRole(rows, field) {
  const ids = new Set();

  for (const row of rows) {
    const id = (row[field] || '').trim();
    if (id) ids.add(id);
  }

  return Array.from(ids);
}

/* Convert "Surname, Given Names" to initials and surname for references. */
function bibliographyName(name) {
  const parts = name.split(',');
  if (parts.length !== 2) return name;

  const surname = parts[0].trim();
  const givenNames = parts[1].trim();
  if (!surname || !givenNames) return name;

  const initials = givenNames.split(/\s+/).map(part => {
    /* Keep all initials already joined together, such as C.B. */
    if (/^(?:\p{L}\.){2,}$/u.test(part)) {
      return Array.from(part.matchAll(/\p{L}/gu), match =>
        `${match[0].toUpperCase()}.`
      ).join(' ');
    }

    /* Keep the hyphen in a hyphenated given name. */
    return part.split('-').map(segment => {
      const match = segment.match(/^\p{L}/u);
      return match ? `${match[0].toUpperCase()}.` : segment;
    }).join('-');
  }).join(' ');

  return `${initials} ${surname}`;
}

/* Resolve IDs to bibliography names; show an ID if its name is missing. */
function namesForIds(ids) {
  return ids.map(id => {
    const name = individualNames.get(id);
    return name ? bibliographyName(name) : `[${id}]`;
  });
}

/* Join names with an ampersand before the final name. */
function joinNames(names) {
  if (names.length <= 1) return names[0] || '';
  if (names.length === 2) return names.join(' & ');

  return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

/* Check whether two roles contain exactly the same individual IDs; this allows for creating something like Thorkelin (ed. and trans.)*/
function sameIndividuals(firstIds, secondIds) {
  return firstIds.length === secondIds.length &&
    firstIds.every(id => secondIds.includes(id));
}

/* Translate format filter values into publications.csv values. */
const formatValues = {
  'book': 'Book',
  'pamphlet': 'Pamphlet',
  'chapter-in-book': 'Chapter in Book',
  'article-in-periodical': 'Article in Periodical',
  'note-in-periodical': 'Note in Periodical',
  'dissertation': 'Dissertation',
  'other': 'Other'
};

/* Extract the year from an ID such as P1880.001. */
function publicationYear(id) {
  const match = id.match(/^P(\d{4})(?!\d)/);
  return match ? Number(match[1]) : null;
}

/* Read the ID year and any valid month and day from publicationDate. */
function publicationDateParts(id, rows) {
  const year = publicationYear(id);
  const date = firstValue(rows, 'publicationDate');

  if (year === null) {
    return { year: null, month: null, day: null };
  }

  /* Recognise YYYY-MM and YYYY-MM-DD. */
  const match = date.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);

  if (!match || Number(match[1]) !== year) {
    return { year, month: null, day: null };
  }

  const month = Number(match[2]);
  const day = match[3] ? Number(match[3]) : null;

  if (month < 1 || month > 12) {
    return { year, month: null, day: null };
  }

  if (day !== null) {
    const checkedDate = new Date(0);
    checkedDate.setUTCFullYear(year, month - 1, day);

    /* If the day is invalid, keep the valid year and month. */
    if (
      checkedDate.getUTCFullYear() !== year ||
      checkedDate.getUTCMonth() !== month - 1 ||
      checkedDate.getUTCDate() !== day
    ) {
      return { year, month, day: null };
    }
  }

  return { year, month, day };
}

/* Compare two publication entries by year, month and day. */
function comparePublicationDates(firstEntry, secondEntry, descending = false) {
  const [firstId, firstRows] = firstEntry;
  const [secondId, secondRows] = secondEntry;

  const first = publicationDateParts(firstId, firstRows);
  const second = publicationDateParts(secondId, secondRows);

  /* Publications without a usable ID year always come last. */
  if (first.year === null && second.year === null) return 0;
  if (first.year === null) return 1;
  if (second.year === null) return -1;

  if (first.year !== second.year) {
    return descending
      ? second.year - first.year
      : first.year - second.year;
  }

  /* Within a year, year-only dates come first. */
  if (first.month === null && second.month === null) return 0;
  if (first.month === null) return -1;
  if (second.month === null) return 1;

  if (first.month !== second.month) {
    return descending
      ? second.month - first.month
      : first.month - second.month;
  }

  /* Within a month, month-only dates come first. */
  if (first.day === null && second.day === null) return 0;
  if (first.day === null) return -1;
  if (second.day === null) return 1;

  return descending
    ? second.day - first.day
    : first.day - second.day;
}

/* Match a publication against the currently connected filters. */
function matchesSupportedFilters(id, rows, filters) {
  /* Language: match any selected language. */
  if (filters.language.length > 0) {
    const matchesLanguage = rows.some(row =>
      filters.language.includes((row.language || '').trim())
    );

    if (!matchesLanguage) return false;
  }

  /* Date: use the year from the publication ID. */
  if (filters.dateFrom || filters.dateTo) {
    const year = publicationYear(id);

    if (year === null) return false;
    if (filters.dateFrom && year < Number(filters.dateFrom)) return false;
    if (filters.dateTo && year > Number(filters.dateTo)) return false;
  }

  /* Individual: match any selected person in the supported roles. */
  if (filters.individual.length > 0) {
    const matchesIndividual = rows.some(row =>
      ['authorID', 'editorID', 'translatorID', 'contributorID'].some(field =>
        filters.individual.includes((row[field] || '').trim())
      )
    );

    if (!matchesIndividual) return false;
  }

  /* Format: match any selected format. */
  if (filters.format.length > 0) {
    const selectedFormats = filters.format.map(value => formatValues[value]);
    const matchesFormat = rows.some(row =>
      selectedFormats.includes((row.format || '').trim())
    );

    if (!matchesFormat) return false;
  }

  return true;
}

/* Add plain text safely to a bibliography item. */
function appendText(element, text) {
  element.appendChild(document.createTextNode(text));
}

/* Build the author, editor and translator text around a title. */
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
    /* Label combinations without an agreed reference format for now. */
    const roles = [];
    if (authors) roles.push(`Authors: ${authors}`);
    if (editors) roles.push(`Editors: ${editors}`);
    if (translators) roles.push(`Translators: ${translators}`);
    beforeTitle = `${roles.join('; ')}; `;
  }

  return { beforeTitle, afterTitle };
}

/* Format Book and Other references with italic titles. */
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

/* Format periodical articles and notes. */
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

  /* If the periodical name is missing, label the volume explicitly. */
  if (volume) {
    appendText(item, periodical ? ` ${volume}` : `, vol. ${volume}`);
  }

  appendText(item, ` (${date})`);

  if (pages) {
    appendText(item, `: ${pages}`);
  }

  if (!pages.endsWith('.')) appendText(item, '.');
}

/* Format a chapter using its containing book from the complete export. */
function appendChapterReference(item, rows) {
  const { beforeTitle, afterTitle } = referenceCredits(rows);
  const title = firstValue(rows, 'title') || 'Untitled publication';
  const bookId = firstValue(rows, 'isInBook');
  const pages = firstValue(rows, 'pages');

  appendText(item, `${beforeTitle}‘${title}’${afterTitle}, in: `);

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

  /* Use p. for a single page and pp. for a range. */
  if (pages) {
    const pageLabel = /[-–—]/.test(pages) ? 'pp.' : 'p.';
    appendText(item, `, ${pageLabel} ${pages}`);
  }

  if (!pages.endsWith('.')) {
    appendText(item, '.');
  }
}

/* Create one linked list item and choose its reference formatter. */
function createPublicationItem(id, rows) {
  const item = document.createElement('li');

  const link = document.createElement('a');
  link.href = `./pub.html?id=${encodeURIComponent(id)}`;
  link.className = 'publication-item-link';
  item.appendChild(link);

  const idLabel = document.createElement('span');
  idLabel.textContent = id;
  idLabel.style.fontSize = '0.8em';
  idLabel.style.fontWeight = 'bold';
  idLabel.style.verticalAlign = 'middle';
  idLabel.style.marginRight = '0.5em';
  link.appendChild(idLabel);

  const format = firstValue(rows, 'format');

  if (format === 'Book' || format === 'Pamphlet' || format === 'Other') {
    appendBookReference(link, rows);
  } else if (
    format === 'Article in Periodical' ||
    format === 'Note in Periodical'
  ) {
    appendPeriodicalReference(link, rows);
  } else if (format === 'Chapter in Book') {
    appendChapterReference(link, rows);
  } else {
    /* Formats without a dedicated formatter retain the simple preview. */
    const title = firstValue(rows, 'title') || 'Untitled publication';
    const date = firstValue(rows, 'publicationDate') || 'Date unknown';
    appendText(link, `${title} (${date})`);
  }

  return item;
}

/* Compare surnames without case-sensitive ordering. */
const surnameCollator = new Intl.Collator(undefined, {
  sensitivity: 'base',
  numeric: true
});

/* Select the first author, or the first editor or translator if needed. */
function surnameForSorting(rows) {
  const id =
    idsForRole(rows, 'authorID')[0] ||
    idsForRole(rows, 'editorID')[0] ||
    idsForRole(rows, 'translatorID')[0];

  if (!id) return '';

  const name = individualNames.get(id);
  if (!name) return '';

  return name.split(',')[0].trim();
}

/* Sort by date or surname, keeping missing values last. */
function sortPublications(publications, sortBy) {
  const isDateSort = sortBy.startsWith('date-');
  const descending = sortBy.endsWith('-desc');

  publications.sort((firstEntry, secondEntry) => {
    if (isDateSort) {
      return comparePublicationDates(firstEntry, secondEntry, descending);
    }

    const firstSurname = surnameForSorting(firstEntry[1]) || null;
    const secondSurname = surnameForSorting(secondEntry[1]) || null;

    /* Publications without a usable surname always come last. */
    if (firstSurname === null && secondSurname === null) return 0;
    if (firstSurname === null) return 1;
    if (secondSurname === null) return -1;

    const comparison = surnameCollator.compare(firstSurname, secondSurname);

    if (comparison !== 0) {
      return descending ? -comparison : comparison;
    }

    /* Within the same surname, sort dates from old to new. */
    return comparePublicationDates(firstEntry, secondEntry);
  });
}

/* Filter and sort results, then render the current page or all results. */
function renderPublicationList() {
  if (!loadedPublications || !window.ExplorerFilters) return;

  const status = document.getElementById('publication-list-status');
  const list = document.getElementById('publication-list');
  const filters = window.ExplorerFilters.getState();

  const matches = Array.from(loadedPublications.entries()).filter(
    ([id, rows]) => matchesSupportedFilters(id, rows, filters)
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

  /* Update pagination and the show-all toggle. */
  const pagination = document.getElementById('publication-pagination');
  const previousButton = document.getElementById('previous-page');
  const nextButton = document.getElementById('next-page');
  const pageIndicator = document.getElementById('page-indicator');
  const showAllButton = document.getElementById('show-all-results');

  pagination.hidden = showAllResults || totalPages <= 1;
  previousButton.disabled = currentPage === 1;
  nextButton.disabled = currentPage === totalPages;
  pageIndicator.textContent = `Page ${currentPage} of ${totalPages}`;

  /* Keep the toggle available in show-all mode even after filtering. */
  showAllButton.hidden = !showAllResults && matches.length <= publicationsPerPage;
  showAllButton.textContent = showAllResults
    ? 'Show 50 per page'
    : 'Show all results';
}

/* Redraw when applied filters change, including chip removal. */
document.addEventListener('filters:change', () => {
  currentPage = 1;
  renderPublicationList();
});

/* Connect the previous and next page buttons. */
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

/* Switch between paginated and show-all modes. */
document.getElementById('show-all-results').addEventListener('click', () => {
  showAllResults = !showAllResults;
  currentPage = 1;
  renderPublicationList();
});

/* Re-sort applied results and return to page one. */
document.getElementById('publication-sort').addEventListener('change', () => {
  currentPage = 1;
  renderPublicationList();
});

/* Load shared data and initialise the publication list. */
async function initialisePublicationList() {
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