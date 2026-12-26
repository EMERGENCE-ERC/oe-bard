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
          if (definition.key === 'format') {
            state.format = Array.from(
            controls.format.querySelectorAll('input[type="checkbox"]:checked')
            ).map(checkbox => checkbox.value);
    } else {
            state[definition.key] = controls[definition.key].value.trim();
            }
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
 const active = filterDefinitions.filter(
  definition => filterState[definition.key].length > 0
);

  ribbon.replaceChildren();
  ribbon.hidden = active.length === 0;
  if (active.length === 0) return;

  const heading = document.createElement('span');
  heading.className = 'filter-ribbon-label';
  heading.textContent = 'Active filters: ';
  ribbon.append(heading);

  // Show both year fields as one date button.
  if (filterState.dateFrom !== '' || filterState.dateTo !== '') {
    const from = filterState.dateFrom || '1786';
    const to = filterState.dateTo || '1914';
    const label = `Date: ${from}–${to}`;

    const dateButton = document.createElement('button');
    dateButton.type = 'button';
    dateButton.className = 'filter-chip';
    dateButton.textContent = `${label} ×`;
    dateButton.setAttribute('aria-label', `Remove filter ${label}`);

    dateButton.addEventListener('click', () => {
      controls.dateFrom.value = '';
      controls.dateTo.value = '';
      controls.dateFrom.setCustomValidity('');
      controls.dateTo.setCustomValidity('');

      applyState({
        ...filterState,
        dateFrom: '',
        dateTo: ''
      });

      controls.dateFrom.focus();
    });

    ribbon.append(dateButton);
  }

  // Show all other active filters as individual buttons.
  for (const definition of active) {
    if (definition.key === 'dateFrom' || definition.key === 'dateTo') {
      continue;
    }
    if (definition.key === 'format') {
  for (const value of filterState.format) {
    const checkbox = Array.from(
      controls.format.querySelectorAll('input[type="checkbox"]')
    ).find(input => input.value === value);

    const formatName = checkbox
      ? checkbox.closest('label').textContent.trim()
      : value;

    const label = `Format: ${formatName}`;
    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'filter-chip';
    removeButton.textContent = `${label} ×`;
    removeButton.setAttribute('aria-label', `Remove filter ${label}`);

    removeButton.addEventListener('click', () => {
      if (checkbox) checkbox.checked = false;
      updateFormatButton();

      applyState({
        ...filterState,
        format: filterState.format.filter(format => format !== value)
      });

      document.getElementById('format-toggle').focus();
    });

    ribbon.append(removeButton);
  }

  continue;
}
    const label = `${definition.label}: ${displayValue(
      definition,
      filterState[definition.key]
    )}`;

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
  if (definition.key === 'format') {
    controls.format
      .querySelectorAll('input[type="checkbox"]')
      .forEach(checkbox => {
        checkbox.checked = false;
      });
  } else {
    controls[definition.key].value = '';
  }
}

updateFormatButton();

    controls.dateFrom.setCustomValidity('');
    controls.dateTo.setCustomValidity('');
    updateFilters();
    controls.dateFrom.focus();
  });

  ribbon.append(clearButton);
}

    function updateFilters() {
     applyState(readFilterState());
    }

    function copyState(state) {
        return {
         ...state,
        format: [...state.format]
        };
    }

    function applyState(nextState) {
     const serialised = JSON.stringify(nextState);
      // Some controls emit both input and change; only publish a real change once.
      if (serialised === previousState) return;

      filterState = copyState(nextState);
      previousState = serialised;
      renderRibbon();

      // Send a separate snapshot so listeners cannot modify the shared state.
      document.dispatchEvent(new CustomEvent('filters:change', {
       detail: copyState(filterState)
      }));
    }

    window.ExplorerFilters = {
      // Consumers receive a copy, not the shared object itself.
      getState() {
       return copyState(filterState);
      }
    };



    const applyButton = document.getElementById('apply-filters');

    if (!applyButton) {
    console.error('Filter setup could not find the Apply filters button.');
    return;
    }

// Remove an old date-order error when either date is edited.
controls.dateFrom.addEventListener('input', () => {
  controls.dateFrom.setCustomValidity('');
});

controls.dateTo.addEventListener('input', () => {
  controls.dateFrom.setCustomValidity('');
});

applyButton.addEventListener('click', () => {
  const from = controls.dateFrom;
  const to = controls.dateTo;

  // Clear any previous date-order error before checking again.
  from.setCustomValidity('');

  // Check the HTML min, max and whole-number requirements.
  if (!from.reportValidity()) return;
  if (!to.reportValidity()) return;

  // Check that the start year is not later than the end year.
  if (from.value !== '' && to.value !== '' &&
      Number(from.value) > Number(to.value)) {
    from.setCustomValidity('The From year must not be later than the To year.');
    from.reportValidity();
    return;
  }

  updateFilters();
});

const formatToggle = document.getElementById('format-toggle');
const formatOptions = document.getElementById('format-options');

function updateFormatButton() {
  const count = controls.format.querySelectorAll(
    'input[type="checkbox"]:checked'
  ).length;

  if (count === 0) {
    formatToggle.textContent = 'All formats';
  } else if (count === 1) {
    formatToggle.textContent = '1 format selected';
  } else {
    formatToggle.textContent = `${count} formats selected`;
  }
}

function setFormatOpen(open) {
  formatOptions.hidden = !open;
  formatToggle.setAttribute('aria-expanded', String(open));
}

formatToggle.addEventListener('click', () => {
  setFormatOpen(formatOptions.hidden);
});

formatOptions.addEventListener('change', updateFormatButton);

// Close when clicking elsewhere on the page.
document.addEventListener('click', event => {
  if (!controls.format.contains(event.target)) {
    setFormatOpen(false);
  }
});

// Close with Escape and return focus to the dropdown button.
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !formatOptions.hidden) {
    setFormatOpen(false);
    formatToggle.focus();
  }
});

// Show the correct count if the browser restores checked boxes.
updateFormatButton();

    // Read initial values, including values a browser may restore on refresh.
    updateFilters();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialiseFilters, { once: true });
  } else {
    initialiseFilters();
  }
})();