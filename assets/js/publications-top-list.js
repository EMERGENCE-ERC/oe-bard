/* Rank individuals, languages or formats in the explorer's applied publication results. */

(() => {
  'use strict';

  function initialiseTopList() {
    const dashboardButton = document.getElementById('show-dashboard-view');
    const dashboardPanel = document.getElementById('dashboard-panel');
    const typeSelect = document.getElementById('top-list-type');
    const status = document.getElementById('top-list-status');
    const list = document.getElementById('top-list');
    const pagination = document.getElementById('top-list-pagination');
    const previousButton = document.getElementById('top-list-previous');
    const nextButton = document.getElementById('top-list-next');
    const pageIndicator = document.getElementById('top-list-page-indicator');
    const showAllButton = document.getElementById('top-list-show-all');

    if ([dashboardButton, dashboardPanel, typeSelect, status, list, pagination,
      previousButton, nextButton, pageIndicator, showAllButton]
      .some(element => !element)) {
      console.error('The top list is missing one or more elements.');
      return;
    }

    const pageSize = 25;
    const roles = ['authorID', 'editorID', 'translatorID', 'contributorID'];
    let items = [];
    let missingIndividualIds = 0;
    let page = 1;
    let showAll = false;
    let dirty = true;
    let renderVersion = 0;

    /* Count each linked individual once per publication, regardless of role. */
    function countIndividuals(entries, individuals) {
      const namesById = new Map(individuals.map(person => [person.id, person.name]));
      const counts = new Map();

      for (const [, rows] of entries) {
        const ids = new Set();
        for (const row of rows) {
          for (const role of roles) {
            const id = (row[role] || '').trim();
            if (id) ids.add(id);
          }
        }
        for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1);
      }

      let missing = 0;
      const ranked = [...counts].map(([id, count]) => {
        const name = namesById.get(id);
        if (!name) missing++;
        return { id, label: name || `[Individual ID: ${id}]`, count, linkable: Boolean(name) };
      });
      return { ranked, missing };
    }

    /* Follow the applied language or format selections used by the charts. */
    function countCategories(entries, category, filters) {
      const selected = new Set(filters[category]);
      const counts = new Map();

      for (const [, rows] of entries) {
        const values = new Set();
        for (const row of rows) {
          const value = (row[category] || '').trim();
          if (value) values.add(value);
        }
        if (values.size === 0) values.add('');

        for (const value of values) {
          if (selected.size && !selected.has(value)) continue;
          counts.set(value, (counts.get(value) || 0) + 1);
        }
      }

      return [...counts].map(([value, count]) => ({
        id: value,
        label: value || 'Not specified',
        count
      }));
    }

    /* Render only the current page, or every item when Show all is selected. */
    function displayList() {
      const total = items.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      page = Math.min(Math.max(page, 1), totalPages);
      const start = showAll ? 0 : (page - 1) * pageSize;
      const end = showAll ? total : Math.min(start + pageSize, total);
      const visible = items.slice(start, end);
      list.replaceChildren();
      list.start = start + 1;

      for (const item of visible) {
        const li = document.createElement('li');
        if (typeSelect.value === 'individual' && item.linkable) {
          const link = document.createElement('a');
          link.href = `./bio.html?id=${encodeURIComponent(item.id)}`;
          link.textContent = item.label;
          li.appendChild(link);
        } else {
          li.appendChild(document.createTextNode(item.label));
        }
        li.appendChild(document.createTextNode(
          ` — ${item.count} publication${item.count === 1 ? '' : 's'}`
        ));
        list.appendChild(li);
      }

      const hasMultiplePages = total > pageSize;
      pagination.hidden = !hasMultiplePages || showAll;
      previousButton.disabled = page <= 1;
      nextButton.disabled = page >= totalPages;
      pageIndicator.textContent = `Page ${page} of ${totalPages}`;
      showAllButton.hidden = !hasMultiplePages;
      showAllButton.textContent = showAll ? 'Show 25 per page' : 'Show all results';
      showAllButton.setAttribute('aria-pressed', String(showAll));

      const type = typeSelect.value === 'individual'
        ? 'individuals'
        : typeSelect.value === 'language' ? 'languages' : 'formats';
      let message = total
        ? `Showing ${start + 1}–${end} of ${total} ${type}.`
        : `No ${type} found in the matching publications.`;
      if (missingIndividualIds && typeSelect.value === 'individual') {
        message += ` ${missingIndividualIds} individual ID${missingIndividualIds === 1 ? '' : 's'} could not be found in the individuals export; their IDs are shown instead.`;
      }
      status.textContent = message;
    }

    /* Load and count only when the dashboard is open. */
    async function renderTopList() {
      const version = ++renderVersion;
      status.textContent = 'Loading top list…';
      list.replaceChildren();
      pagination.hidden = true;
      showAllButton.hidden = true;

      try {
        const [publications, individuals] = await Promise.all([
          window.OEBardPublicationsReady,
          window.OEBardIndividualsReady
        ]);
        if (version !== renderVersion || dashboardPanel.hidden) return;
        if (!publications || !window.ExplorerPublicationResults || !window.ExplorerFilters) {
          throw new Error('Publication results are not available.');
        }

        const entries = window.ExplorerPublicationResults.getEntries();
        const type = typeSelect.value;
        let ranked;
        missingIndividualIds = 0;

        if (type === 'individual') {
          if (!individuals) throw new Error('Individual data are not available.');
          const result = countIndividuals(entries, individuals);
          ranked = result.ranked;
          missingIndividualIds = result.missing;
        } else if (type === 'language' || type === 'format') {
          ranked = countCategories(entries, type, window.ExplorerFilters.getState());
        } else {
          throw new Error(`Unsupported top-list type: ${type}`);
        }

        ranked.sort((a, b) =>
          b.count - a.count || a.label.localeCompare(b.label) || a.id.localeCompare(b.id)
        );
        items = ranked;
        page = 1;
        dirty = false;
        displayList();
      } catch (error) {
        if (version !== renderVersion || dashboardPanel.hidden) return;
        console.error('Could not prepare the top list:', error);
        items = [];
        list.replaceChildren();
        pagination.hidden = true;
        showAllButton.hidden = true;
        status.textContent = 'The top list could not be loaded. Check the browser console for details.';
        dirty = true;
      }
    }

    dashboardButton.addEventListener('click', () => {
      /* Wait for the dashboard view handler to reveal its panel. */
      queueMicrotask(() => {
        if (!dashboardPanel.hidden && dirty) renderTopList();
      });
    });

    typeSelect.addEventListener('change', () => {
      dirty = true;
      page = 1;
      if (!dashboardPanel.hidden) renderTopList();
    });

    previousButton.addEventListener('click', () => {
      if (page > 1) {
        page--;
        displayList();
      }
    });

    nextButton.addEventListener('click', () => {
      if (page < Math.ceil(items.length / pageSize)) {
        page++;
        displayList();
      }
    });

    showAllButton.addEventListener('click', () => {
      showAll = !showAll;
      page = 1;
      displayList();
    });

    document.addEventListener('publications:results-change', () => {
      dirty = true;
      page = 1;
      if (!dashboardPanel.hidden) renderTopList();
      else renderVersion++;
    });

    if (!dashboardPanel.hidden) renderTopList();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialiseTopList, { once: true });
  } else {
    initialiseTopList();
  }
})();