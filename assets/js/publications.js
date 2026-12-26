(() => {
  'use strict';

  const filterDefinitions = [
    { key: 'dateFrom', id: 'date-from', label: 'From year' },
    { key: 'dateTo', id: 'date-to', label: 'To year' },
    { key: 'individual', id: 'individual', label: 'Individual' },
    { key: 'format', id: 'format', label: 'Format' },
    { key: 'language', id: 'language', label: 'Language' },
    { key: 'subject', id: 'subject', label: 'Subject' },
    { key: 'periodical', id: 'periodical', label: 'Periodical' },
    { key: 'role', id: 'role', label: 'Role' },
    { key: 'publicationPlace', id: 'publication-place', label: 'Publication place' }
  ];

  function initialiseFilters() {
    const ribbon = document.getElementById('filter-ribbon');
    const missingIds = filterDefinitions
      .filter(definition => !document.getElementById(definition.id))
      .map(definition => definition.id);

    if (!ribbon || missingIds.length > 0) {
      const missing = [...(!ribbon ? ['filter-ribbon'] : []), ...missingIds];
      console.error('Filter setup could not start. Missing element IDs:', missing.join(', '));
      return;
    }

    const controls = Object.fromEntries(
      filterDefinitions.map(definition => [
        definition.key,
        document.getElementById(definition.id)
      ])
    );

    let filterState = {};
    let previousState = null;

    function readFilterState() {
      const state = {};
      for (const definition of filterDefinitions) {
        // Values are strings for now, including years. Empty means no filter.
        state[definition.key] = controls[definition.key].value.trim();
      }
      return state;
    }

  function displayValue(definition, value) {
  const control = controls[definition.key];

  if (control instanceof HTMLSelectElement) {
    const option = Array.from(control.options).find(
      option => option.value === value
    );
    return option ? option.textContent.trim() : value;
  }

  return value;
}

    function renderRibbon() {
      const active = filterDefinitions.filter(definition => filterState[definition.key] !== '');
      ribbon.replaceChildren();
      ribbon.hidden = active.length === 0;
      if (active.length === 0) return;

      const heading = document.createElement('span');
      heading.className = 'filter-ribbon-label';
      heading.textContent = 'Active filters: ';
      ribbon.append(heading);

      for (const definition of active) {
        const label = `${definition.label}: ${displayValue(definition, filterState[definition.key])}`;
        const removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.className = 'filter-chip';
        removeButton.textContent = `${label} ×`;
        removeButton.setAttribute('aria-label', `Remove filter ${label}`);
        removeButton.addEventListener('click', () => {
          const control = controls[definition.key];
          control.value = '';
            applyState({ ...filterState, [definition.key]: '' });
            control.focus();
        });
        ribbon.append(removeButton);
      }

      const clearButton = document.createElement('button');
      clearButton.type = 'button';
      clearButton.className = 'filter-clear-all';
      clearButton.textContent = 'Clear all';
      clearButton.addEventListener('click', () => {
        for (const definition of filterDefinitions) {
          controls[definition.key].value = '';
        }
        updateFilters();
        controls[filterDefinitions[0].key].focus();
      });
      ribbon.append(clearButton);
    }

    function updateFilters() {
     applyState(readFilterState());
    }

    function applyState(nextState) {
     const serialised = JSON.stringify(nextState);
      // Some controls emit both input and change; only publish a real change once.
      if (serialised === previousState) return;

      filterState = nextState;
      previousState = serialised;
      renderRibbon();

      // Send a separate snapshot so listeners cannot modify the shared state.
      document.dispatchEvent(new CustomEvent('filters:change', {
        detail: { ...filterState }
      }));
    }

    window.ExplorerFilters = {
      // Consumers receive a copy, not the shared object itself.
      getState() {
        return { ...filterState };
      }
    };



    const applyButton = document.getElementById('apply-filters');

    if (!applyButton) {
    console.error('Filter setup could not find the Apply filters button.');
    return;
    }

    applyButton.addEventListener('click', updateFilters);

    // Read initial values, including values a browser may restore on refresh.
    updateFilters();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialiseFilters, { once: true });
  } else {
    initialiseFilters();
  }
})();