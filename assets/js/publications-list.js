/* Render reusable publication lists, including references, sorting and pagination. */

(() => {
  'use strict';

  const pageSize = 50;
  const roleFields = ['authorID', 'editorID', 'translatorID', 'contributorID'];
  const formatValues = {
    'book': 'Book',
    'pamphlet': 'Pamphlet',
    'chapter-in-book': 'Chapter in Book',
    'article-in-periodical': 'Article in Periodical',
    'note-in-periodical': 'Note in Periodical',
    'dissertation': 'Dissertation',
    'other': 'Other'
  };

  function firstValue(rows, field) {
    const row = rows.find(item => (item[field] || '').trim());
    return row ? row[field].trim() : '';
  }

  function idsForRole(rows, field) {
    return [...new Set(rows.map(row => (row[field] || '').trim()).filter(Boolean))];
  }

  /* The publication ID supplies the year; dates may supply a month and day. */
  function publicationYear(id) {
    const match = id.match(/^P(\d{4})(?!\d)/);
    return match ? Number(match[1]) : null;
  }

  function publicationDateParts(id, rows) {
    const year = publicationYear(id);
    const date = firstValue(rows, 'publicationDate');
    if (year === null) return { year: null, month: null, day: null };

    const match = date.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
    if (!match || Number(match[1]) !== year) return { year, month: null, day: null };

    const month = Number(match[2]);
    const day = match[3] ? Number(match[3]) : null;
    if (month < 1 || month > 12) return { year, month: null, day: null };

    if (day !== null) {
      const checkedDate = new Date(0);
      checkedDate.setUTCFullYear(year, month - 1, day);
      if (checkedDate.getUTCFullYear() !== year ||
          checkedDate.getUTCMonth() !== month - 1 ||
          checkedDate.getUTCDate() !== day) {
        return { year, month, day: null };
      }
    }
    return { year, month, day };
  }

  function comparePublicationDates(firstEntry, secondEntry, descending = false) {
    const first = publicationDateParts(firstEntry[0], firstEntry[1]);
    const second = publicationDateParts(secondEntry[0], secondEntry[1]);

    if (first.year === null && second.year === null) return 0;
    if (first.year === null) return 1;
    if (second.year === null) return -1;
    if (first.year !== second.year) return descending ? second.year - first.year : first.year - second.year;

    /* Less precise dates come first within the same year or month. */
    if (first.month === null && second.month === null) return 0;
    if (first.month === null) return -1;
    if (second.month === null) return 1;
    if (first.month !== second.month) return descending ? second.month - first.month : first.month - second.month;
    if (first.day === null && second.day === null) return 0;
    if (first.day === null) return -1;
    if (second.day === null) return 1;
    return descending ? second.day - first.day : first.day - second.day;
  }

  function bibliographyName(name) {
    const parts = name.split(',');
    if (parts.length !== 2) return name;
    const surname = parts[0].trim();
    const givenNames = parts[1].trim();
    if (!surname || !givenNames) return name;

    const initials = givenNames.split(/\s+/).map(part => {
      if (/^(?:\p{L}\.){2,}$/u.test(part)) {
        return Array.from(part.matchAll(/\p{L}/gu), match => `${match[0].toUpperCase()}.`).join(' ');
      }
      return part.split('-').map(segment => {
        const match = segment.match(/^\p{L}/u);
        return match ? `${match[0].toUpperCase()}.` : segment;
      }).join('-');
    }).join(' ');
    return `${initials} ${surname}`;
  }

  function joinNames(names) {
    if (names.length <= 1) return names[0] || '';
    if (names.length === 2) return names.join(' & ');
    return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
  }

  function sameIndividuals(firstIds, secondIds) {
    return firstIds.length === secondIds.length && firstIds.every(id => secondIds.includes(id));
  }

  function appendText(element, text) {
    element.appendChild(document.createTextNode(text));
  }

  /* Create a list instance with its own entries and pagination state. */
  function createList({ root, publications, individuals, statusSuffix = '' }) {
    const names = new Map((individuals || []).map(person => [person.id, person.name]));
    const status = root.querySelector('#publication-list-status');
    const list = root.querySelector('#publication-list');
    const sortControl = root.querySelector('#publication-sort');
    const pagination = root.querySelector('#publication-pagination');
    const previousButton = root.querySelector('#previous-page');
    const nextButton = root.querySelector('#next-page');
    const pageIndicator = root.querySelector('#page-indicator');
    const showAllButton = root.querySelector('#show-all-results');
    let entries = [];
    let currentPage = 1;
    let showAllResults = false;

    if ([status, list, sortControl, pagination, previousButton, nextButton, pageIndicator, showAllButton].some(element => !element)) {
      throw new Error('A publication list is missing one or more controls.');
    }

    function namesForIds(ids) {
      return ids.map(id => names.has(id) ? bibliographyName(names.get(id)) : `[${id}]`);
    }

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
        beforeTitle = `${editors} (${editorIds.length === 1 ? 'ed.' : 'eds.'}), `;
      } else if (!authors && !editors && translators) {
        beforeTitle = `${translators} (trans.), `;
      } else if (authors && editors && !translators) {
        beforeTitle = `${authors}, `;
        afterTitle = `, ed. ${editors}`;
      } else if (authors && !editors && translators) {
        beforeTitle = `${authors}, `;
        afterTitle = `, trans. ${translators}`;
      } else if (!authors && editors && translators && sameIndividuals(editorIds, translatorIds)) {
        beforeTitle = `${editors} (${editorIds.length === 1 ? 'ed. and trans.' : 'eds. and trans.'}), `;
      } else if (authors || editors || translators) {
        const roles = [];
        if (authors) roles.push(`Authors: ${authors}`);
        if (editors) roles.push(`Editors: ${editors}`);
        if (translators) roles.push(`Translators: ${translators}`);
        beforeTitle = `${roles.join('; ')}; `;
      }
      return { beforeTitle, afterTitle };
    }

function appendBookReference(element, rows) {
  const { beforeTitle, afterTitle } = referenceCredits(rows);
  const title = firstValue(rows, 'title') || 'Untitled publication';
  const date = firstValue(rows, 'publicationDate') || 'Date unknown';

  const places = [...new Set(
    rows.map(row => (row.publicationLocation || '').trim()).filter(Boolean)
  )];

  appendText(element, beforeTitle);

  const titleElement = document.createElement('em');
  titleElement.textContent = title;
  element.appendChild(titleElement);

  const placeText = places.length ? `${places.join('; ')} ` : '';
  appendText(element, `${afterTitle} (${placeText}${date})`);
}

    function appendPeriodicalReference(element, rows) {
      const { beforeTitle, afterTitle } = referenceCredits(rows);
      const title = firstValue(rows, 'title') || 'Untitled publication';
      const periodical = firstValue(rows, 'isInPeriodical');
      const volume = firstValue(rows, 'isInPeriodicalVolume');
      const date = firstValue(rows, 'publicationDate') || 'Date unknown';
      const pages = firstValue(rows, 'pages');
      appendText(element, `${beforeTitle}‘${title}’${afterTitle}`);
      if (periodical) {
        appendText(element, ', ');
        const periodicalElement = document.createElement('em');
        periodicalElement.textContent = periodical;
        element.appendChild(periodicalElement);
      }
      if (volume) appendText(element, periodical ? ` ${volume}` : `, vol. ${volume}`);
      appendText(element, ` (${date})`);
      if (pages) appendText(element, `: ${pages}`);
      if (!pages.endsWith('.')) appendText(element, '.');
    }

    function appendChapterReference(element, rows) {
      const { beforeTitle, afterTitle } = referenceCredits(rows);
      const title = firstValue(rows, 'title') || 'Untitled publication';
      const bookId = firstValue(rows, 'isInBook');
      const pages = firstValue(rows, 'pages');
      appendText(element, `${beforeTitle}‘${title}’${afterTitle}, in: `);
      const bookRows = bookId ? publications.get(bookId) : null;
      if (!bookId) {
        appendText(element, '[book not specified]');
      } else if (!bookRows) {
        appendText(element, `[book ${bookId} not in export]`);
      } else {
        const bookAuthors = joinNames(namesForIds(idsForRole(bookRows, 'authorID')));
        const bookEditors = joinNames(namesForIds(idsForRole(bookRows, 'editorID')));
        const bookTitle = firstValue(bookRows, 'title') || 'Untitled book';
        const bookDate = firstValue(bookRows, 'publicationDate') || 'Date unknown';
        if (bookAuthors) appendText(element, `${bookAuthors}, `);
        const titleElement = document.createElement('em');
        titleElement.textContent = bookTitle;
        element.appendChild(titleElement);
        if (bookEditors) appendText(element, `, ed. ${bookEditors}`);
        appendText(element, ` (${bookDate})`);
      }
      if (pages) appendText(element, `, ${/[-–—]/.test(pages) ? 'pp.' : 'p.'} ${pages}`);
      if (!pages.endsWith('.')) appendText(element, '.');
    }

    /* This formatter can also be used for a publication-page heading. */
    function appendReference(element, rows) {
      const format = firstValue(rows, 'format');
if (format === 'Book' || format === 'Pamphlet' || format === 'Other') {
  appendBookReference(element, rows);
} else if (format === 'Dissertation') {
  appendBookReference(element, rows);
  appendText(element, ' [diss.]');
      } else if (format === 'Article in Periodical' || format === 'Note in Periodical') {
        appendPeriodicalReference(element, rows);
      } else if (format === 'Chapter in Book') {
        appendChapterReference(element, rows);
      } else {
        const title = firstValue(rows, 'title') || 'Untitled publication';
        const date = firstValue(rows, 'publicationDate') || 'Date unknown';
        appendText(element, `${title} (${date})`);
      }
    }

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
      appendReference(link, rows);
      return item;
    }

    const surnameCollator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
    function surnameForSorting(rows) {
      const id = idsForRole(rows, 'authorID')[0] || idsForRole(rows, 'editorID')[0] || idsForRole(rows, 'translatorID')[0];
      const name = id ? names.get(id) : '';
      return name ? name.split(',')[0].trim() : '';
    }

    function sortPublications(items, sortBy) {
      const isDateSort = sortBy.startsWith('date-');
      const descending = sortBy.endsWith('-desc');
      items.sort((first, second) => {
        if (isDateSort) return comparePublicationDates(first, second, descending);
        const firstSurname = surnameForSorting(first[1]) || null;
        const secondSurname = surnameForSorting(second[1]) || null;
        if (firstSurname === null && secondSurname === null) return 0;
        if (firstSurname === null) return 1;
        if (secondSurname === null) return -1;
        const comparison = surnameCollator.compare(firstSurname, secondSurname);
        if (comparison !== 0) return descending ? -comparison : comparison;
        return comparePublicationDates(first, second);
      });
    }

    function render() {
      const matches = entries.slice();
      sortPublications(matches, sortControl.value);
      const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
      currentPage = Math.min(currentPage, totalPages);
      const startIndex = showAllResults ? 0 : (currentPage - 1) * pageSize;
      const visible = showAllResults ? matches : matches.slice(startIndex, startIndex + pageSize);
      list.replaceChildren();
      for (const [id, rows] of visible) list.appendChild(createPublicationItem(id, rows));

      const firstShown = matches.length === 0 ? 0 : startIndex + 1;
      const lastShown = startIndex + visible.length;
      status.textContent = `Showing ${firstShown}–${lastShown} of ${matches.length} publications${statusSuffix}`;
      pagination.hidden = showAllResults || totalPages <= 1;
      previousButton.disabled = currentPage === 1;
      nextButton.disabled = currentPage === totalPages;
      pageIndicator.textContent = `Page ${currentPage} of ${totalPages}`;
      showAllButton.hidden = !showAllResults && matches.length <= pageSize;
      showAllButton.textContent = showAllResults ? 'Show 50 per page' : 'Show all results';
    }

    previousButton.addEventListener('click', () => {
      if (currentPage > 1) { currentPage--; render(); }
    });
    nextButton.addEventListener('click', () => { currentPage++; render(); });
    showAllButton.addEventListener('click', () => { showAllResults = !showAllResults; currentPage = 1; render(); });
    sortControl.addEventListener('change', () => { currentPage = 1; render(); });

    return {
      setEntries(newEntries) {
        entries = Array.from(newEntries);
        currentPage = 1;
        render();
      },
      appendReference
    };
  }

  /* Match the explorer's applied filters, not its pending selections. */
  function matchesExplorerFilters(id, rows, filters) {
    if (filters.language.length && !rows.some(row => filters.language.includes((row.language || '').trim()))) return false;
    if (filters.dateFrom || filters.dateTo) {
      const year = publicationYear(id);
      if (year === null || (filters.dateFrom && year < Number(filters.dateFrom)) ||
          (filters.dateTo && year > Number(filters.dateTo))) return false;
    }
    if (filters.individual.length && !rows.some(row => roleFields.some(field => filters.individual.includes((row[field] || '').trim())))) return false;
    if (filters.format.length) {
      const selectedFormats = filters.format.map(value => formatValues[value]);
      if (!rows.some(row => selectedFormats.includes((row.format || '').trim()))) return false;
    }
    if (filters.location) {
      const { name, fields } = filters.location;
      const names = Array.isArray(filters.location.names)
        ? new Set(filters.location.names)
        : new Set([name]);

      const matchesLocation = rows.some(row =>
        fields.some(field => names.has((row[field] || '').trim()))
      );
      if (!matchesLocation) return false;
    }
    return true;
  }

  /* Load one shared dataset and initialise the list appropriate to this page. */
  async function initialiseLists() {
    const explorerRoot = document.getElementById('publication-list')?.closest('.results-panel');
    const relatedRoot = document.getElementById('related-publications');
    if (!explorerRoot && !relatedRoot) return;

    let publications;
    let individuals;
    try {
      [publications, individuals] = await Promise.all([
        window.OEBardPublicationsReady,
        window.OEBardIndividualsReady
      ]);
    } catch (error) {
      console.error('Could not load publication list data:', error);
      const root = explorerRoot || relatedRoot;
      const status = root.querySelector('#publication-list-status');
      if (status) status.textContent = 'Publications could not be loaded.';
      return;
    }
    if (!publications) {
      const root = explorerRoot || relatedRoot;
      const status = root.querySelector('#publication-list-status');
      if (status) status.textContent = 'Publications could not be loaded.';
      return;
    }
    if (!Array.isArray(individuals)) {
      console.warn('Individual names are unavailable; IDs will be shown instead.');
      individuals = [];
    }

    if (explorerRoot) {
      const status = explorerRoot.querySelector('#publication-list-status');
      if (!window.ExplorerFilters) {
        status.textContent = 'The filters could not be initialised.';
        return;
      }
      const list = createList({
        root: explorerRoot,
        publications,
        individuals,
        statusSuffix: ' matching the supported filters. Currently, date, individual, language, format and map location filters are connected.'
      });
      /* Share all applied results with the dashboard and future views. */
      let matches = [];

      window.ExplorerPublicationResults = {
      getEntries() {
      return matches.slice();
        }
      };

      function updateExplorerList() {
      const filters = window.ExplorerFilters.getState();

      matches = Array.from(publications.entries()).filter(
       ([id, rows]) => matchesExplorerFilters(id, rows, filters)
      );

      list.setEntries(matches);
      document.dispatchEvent(new Event('publications:results-change'));
      }

      document.addEventListener('filters:change', updateExplorerList);
      updateExplorerList();
    }

    if (relatedRoot) {
      const id = (new URLSearchParams(window.location.search).get('id') || '').trim();
      const rows = publications.get(id);
      if (!rows) return;
      const list = createList({
       root: relatedRoot,
        publications,
        individuals,
        statusSuffix: '.'
      });

      /* Use the same reference formatting for the publication heading. */
      const heading = document.getElementById('publication-heading');
      if (heading) {
         heading.replaceChildren();
         list.appendReference(heading, rows);
        }

      const relatedIds = [...new Set(rows.map(row => (row.relatedPublication || '').trim()).filter(Boolean))];
      if (relatedIds.length === 0) return;

      const entries = relatedIds.filter(relatedId => publications.has(relatedId))
        .map(relatedId => [relatedId, publications.get(relatedId)]);
      const missing = relatedIds.filter(relatedId => !publications.has(relatedId));
      const missingNotice = relatedRoot.querySelector('#related-publication-missing');
      if (missingNotice && missing.length) {
        missingNotice.textContent = `Not in export: ${missing.join(', ')}`;
        missingNotice.hidden = false;
      }
      relatedRoot.hidden = false;
      list.setEntries(entries);
    }
  }

  window.OEBardPublicationList = {
  create: createList,
  publicationYear
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialiseLists, { once: true });
  } else {
    initialiseLists();
  }
})();