/* Manage pending and applied publication filters, including map locations. */

(() => {
  'use strict';

  // Populated from individuals_basic.csv when the page loads.
  let individuals = [];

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
    const requiredIds = [
      'filter-ribbon',
      'apply-filters',
      'individual-options',
      'format-toggle',
      'format-options',
      'language-toggle',
      'language-options',
      ...filterDefinitions.map(definition => definition.id)
    ];
    const missingIds = requiredIds.filter(id => !document.getElementById(id));

    if (missingIds.length > 0) {
      console.error('Filter setup could not start. Missing element IDs:', missingIds.join(', '));
      return;
    }

    const ribbon = document.getElementById('filter-ribbon');
    const applyButton = document.getElementById('apply-filters');
    const individualOptions = document.getElementById('individual-options');
    const formatToggle = document.getElementById('format-toggle');
    const formatOptions = document.getElementById('format-options');
    const languageToggle = document.getElementById('language-toggle');
    const languageOptions = document.getElementById('language-options');

    const controls = Object.fromEntries(
      filterDefinitions.map(definition => [
        definition.key,
        document.getElementById(definition.id)
      ])
    );

    // These selections are pending until Apply filters is clicked.
    const selectedIndividuals = new Set();
    let suppressIndividualFocusOpen = false;
    let filterState = {};
    let previousState = null;

    /* Copy a location or area filter without sharing its arrays. */
    function copyLocation(location) {
      if (!location) return null;

      const copy = {
        ...location,
        fields: [...location.fields]
      };

      if (Array.isArray(location.names)) {
        copy.names = [...location.names];
      }

      return copy;
    }

    function readFilterState() {
      const state = {};

      for (const definition of filterDefinitions) {
        if (definition.key === 'individual') {
          state.individual = Array.from(selectedIndividuals);
        } else if (definition.key === 'format') {
          state.format = Array.from(
            controls.format.querySelectorAll('input[type="checkbox"]:checked')
          ).map(checkbox => checkbox.value);
        } else if (definition.key === 'language') {
          state.language = Array.from(
            controls.language.querySelectorAll('input[type="checkbox"]:checked')
          ).map(checkbox => checkbox.value);
        } else {
          // Other values, including years, are strings. Empty means no filter.
          state[definition.key] = controls[definition.key].value.trim();
        }
      }

      /* Keep the applied map filter when reading the other controls. */
      state.location = copyLocation(filterState.location);

      return state;
    }

    function copyState(state) {
      return {
        ...state,
        individual: [...state.individual],
        format: [...state.format],
        language: [...state.language],
        location: copyLocation(state.location)
      };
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

    function renderIndividualOptions(focusId = null) {
      const search = controls.individual.value.trim().toLowerCase();
      const selected = individuals.filter(person =>
        selectedIndividuals.has(person.id)
      );
      const matches = individuals.filter(person =>
        !selectedIndividuals.has(person.id) &&
        search !== '' &&
        person.name.toLowerCase().startsWith(search)
      );
      const visiblePeople = [...selected, ...matches];
      let checkboxToFocus = null;

      individualOptions.replaceChildren();

      const count = selectedIndividuals.size;
      let individualSelectionText;

      if (count === 0) {
        individualSelectionText = 'No individuals selected';
      } else if (count === 1) {
        individualSelectionText = '1 individual selected';
      } else {
        individualSelectionText = `${count} individuals selected`;
      }

      const instruction = document.createElement('div');
      instruction.className = 'individual-options-instruction';
      instruction.textContent = individualSelectionText;
      individualOptions.append(instruction);

      if (visiblePeople.length === 0) {
        const message = document.createElement('div');
        message.textContent = search
          ? 'No matching individuals.'
          : 'Type to search for an individual.';
        individualOptions.append(message);
        return;
      }

      for (const person of visiblePeople) {
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.value = person.id;
        checkbox.checked = selectedIndividuals.has(person.id);

        checkbox.addEventListener('change', () => {
          if (checkbox.checked) {
            selectedIndividuals.add(person.id);
          } else {
            selectedIndividuals.delete(person.id);
          }

          // Reorder selected names to the top and keep keyboard focus if possible.
          renderIndividualOptions(person.id);
        });

        label.append(checkbox, document.createTextNode(` ${person.name}`));
        individualOptions.append(label);

        if (person.id === focusId) checkboxToFocus = checkbox;
      }

      if (focusId !== null) {
        if (checkboxToFocus) {
          checkboxToFocus.focus();
        } else {
          controls.individual.focus();
        }
      }
    }

    function openIndividualOptions() {
      renderIndividualOptions();
      individualOptions.hidden = false;
    }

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

    function updateLanguageButton() {
      const count = controls.language.querySelectorAll(
        'input[type="checkbox"]:checked'
      ).length;

      if (count === 0) {
        languageToggle.textContent = 'All languages';
      } else if (count === 1) {
        languageToggle.textContent = '1 language selected';
      } else {
        languageToggle.textContent = `${count} languages selected`;
      }
    }

    function setLanguageOpen(open) {
      languageOptions.hidden = !open;
      languageToggle.setAttribute('aria-expanded', String(open));
    }

    async function loadLanguageOptions() {
      try {
        const publications = await window.OEBardPublicationsReady;

        if (!publications) {
          throw new Error('Publication data could not be loaded.');
        }

        const languages = new Set();

        for (const rows of publications.values()) {
          for (const row of rows) {
            const language = (row.language || '').trim();
            if (language) languages.add(language);
          }
        }

        if (languages.size === 0) {
          throw new Error('No languages were found in the publication data.');
        }

        languageOptions.replaceChildren();

        const sortedLanguages = Array.from(languages).sort(
          (a, b) => a.localeCompare(b)
        );

        for (const language of sortedLanguages) {
          const label = document.createElement('label');
          const checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.value = language;
          label.append(checkbox, document.createTextNode(` ${language}`));
          languageOptions.append(label);
        }

        languageToggle.disabled = false;
        updateLanguageButton();
      } catch (error) {
        console.error('Could not load language options:', error);
        languageToggle.textContent = 'Languages could not be loaded';
      }
    }

    function renderRibbon() {
      const active = filterDefinitions.filter(
        definition => filterState[definition.key].length > 0
      );

      ribbon.replaceChildren();
      ribbon.hidden = active.length === 0 && !filterState.location;
      if (ribbon.hidden) return;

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

          applyState({ ...filterState, dateFrom: '', dateTo: '' });
          controls.dateFrom.focus();
        });

        ribbon.append(dateButton);
      }

      if (filterState.location) {
        const location = filterState.location;
        const categoryLabels = {
          publicationLocation: 'Place of publication',
          authorLocation: 'Author location',
          affiliationLocation: 'Author affiliation'
        };
        const categories = location.fields
          .map(field => categoryLabels[field] || field)
          .join('; ');
        const label = Array.isArray(location.names)
          ? `Area: Drawn area (${categories})`
          : `Location: ${location.name} (${categories})`;

        const locationButton = document.createElement('button');
        locationButton.type = 'button';
        locationButton.className = 'filter-chip';
        locationButton.textContent = `${label} ×`;
        locationButton.setAttribute('aria-label', `Remove filter ${label}`);

        locationButton.addEventListener('click', () => {
          applyState({ ...filterState, location: null });
          applyButton.focus();
        });

        ribbon.append(locationButton);
      }

      for (const definition of active) {
        if (definition.key === 'dateFrom' || definition.key === 'dateTo') {
          continue;
        }

        if (definition.key === 'individual') {
          for (const id of filterState.individual) {
            const person = individuals.find(item => item.id === id);
            const label = `Individual: ${person ? person.name : id}`;
            const removeButton = document.createElement('button');
            removeButton.type = 'button';
            removeButton.className = 'filter-chip';
            removeButton.textContent = `${label} ×`;
            removeButton.setAttribute('aria-label', `Remove filter ${label}`);

            removeButton.addEventListener('click', () => {
              selectedIndividuals.delete(id);
              if (!individualOptions.hidden) renderIndividualOptions();

              applyState({
                ...filterState,
                individual: filterState.individual.filter(personId => personId !== id)
              });

              applyButton.focus();
            });

            ribbon.append(removeButton);
          }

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

              formatToggle.focus();
            });

            ribbon.append(removeButton);
          }

          continue;
        }

        if (definition.key === 'language') {
          for (const value of filterState.language) {
            const checkbox = Array.from(
              controls.language.querySelectorAll('input[type="checkbox"]')
            ).find(input => input.value === value);
            const label = `Language: ${value}`;
            const removeButton = document.createElement('button');
            removeButton.type = 'button';
            removeButton.className = 'filter-chip';
            removeButton.textContent = `${label} ×`;
            removeButton.setAttribute('aria-label', `Remove filter ${label}`);

            removeButton.addEventListener('click', () => {
              if (checkbox) checkbox.checked = false;
              updateLanguageButton();

              applyState({
                ...filterState,
                language: filterState.language.filter(language => language !== value)
              });

              languageToggle.focus();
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
          if (definition.key === 'individual') {
            controls.individual.value = '';
            selectedIndividuals.clear();
            individualOptions.hidden = true;
          } else if (definition.key === 'format') {
            controls.format
              .querySelectorAll('input[type="checkbox"]')
              .forEach(checkbox => {
                checkbox.checked = false;
              });
          } else if (definition.key === 'language') {
            controls.language
              .querySelectorAll('input[type="checkbox"]')
              .forEach(checkbox => {
                checkbox.checked = false;
              });
          } else {
            controls[definition.key].value = '';
          }
        }

        setFormatOpen(false);
        updateFormatButton();
        setLanguageOpen(false);
        updateLanguageButton();
        controls.dateFrom.setCustomValidity('');
        controls.dateTo.setCustomValidity('');
        applyState({ ...readFilterState(), location: null });
        controls.dateFrom.focus();
      });

      ribbon.append(clearButton);
    }

    function updateFilters() {
      applyState(readFilterState());
    }

    function applyState(nextState) {
      const serialised = JSON.stringify(nextState);
      if (serialised === previousState) return;

      filterState = copyState(nextState);
      previousState = serialised;
      renderRibbon();

      // Listeners receive a separate snapshot, not the shared state.
      document.dispatchEvent(new CustomEvent('filters:change', {
        detail: copyState(filterState)
      }));
    }

    window.ExplorerFilters = {
      getState() {
        return copyState(filterState);
      },

      /* Apply a map location without applying pending control changes. */
      setLocation(name, fields) {
        const allowedFields = [
          'publicationLocation',
          'authorLocation',
          'affiliationLocation'
        ];
        const locationName = typeof name === 'string' ? name.trim() : '';
        const selectedFields = Array.isArray(fields)
          ? allowedFields.filter(field => fields.includes(field))
          : [];

        if (!locationName || selectedFields.length === 0) {
          console.error('A location and at least one location category are required.');
          return;
        }

        applyState({
          ...filterState,
          location: {
            name: locationName,
            fields: selectedFields
          }
        });
      },

      /* Apply an area using all valid location names inside it. */
      setArea(names, fields) {
        const allowedFields = [
          'publicationLocation',
          'authorLocation',
          'affiliationLocation'
        ];
        const selectedFields = Array.isArray(fields)
          ? allowedFields.filter(field => fields.includes(field))
          : [];

        if (!Array.isArray(names) || selectedFields.length === 0) {
          console.error('An area and at least one location category are required.');
          return;
        }

        const locationNames = [...new Set(
          names
            .filter(name => typeof name === 'string')
            .map(name => name.trim())
            .filter(Boolean)
        )].sort();

        applyState({
          ...filterState,
          location: {
            name: 'Drawn area',
            names: locationNames,
            fields: selectedFields
          }
        });
      },

      /* Clear an area filter without clearing a point-location filter. */
      clearArea() {
        if (Array.isArray(filterState.location?.names)) {
          applyState({ ...filterState, location: null });
        }
      }
    };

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

      from.setCustomValidity('');
      if (!from.reportValidity()) return;
      if (!to.reportValidity()) return;

      if (from.value !== '' && to.value !== '' &&
          Number(from.value) > Number(to.value)) {
        from.setCustomValidity('The From year must not be later than the To year.');
        from.reportValidity();
        return;
      }

      updateFilters();
    });

    controls.individual.addEventListener('focus', () => {
      if (!suppressIndividualFocusOpen) openIndividualOptions();
    });
    controls.individual.addEventListener('input', openIndividualOptions);

    // Close the individual list when the pointer or focus moves outside it.
    function isInsideIndividualDropdown(target) {
      return target === controls.individual || individualOptions.contains(target);
    }

    document.addEventListener('pointerdown', event => {
      if (!isInsideIndividualDropdown(event.target)) {
        individualOptions.hidden = true;
      }
    });
    document.addEventListener('focusin', event => {
      if (!isInsideIndividualDropdown(event.target)) {
        individualOptions.hidden = true;
      }
    });

    formatToggle.addEventListener('click', () => {
      setFormatOpen(formatOptions.hidden);
    });
    formatOptions.addEventListener('change', updateFormatButton);

    languageToggle.addEventListener('click', () => {
      setLanguageOpen(languageOptions.hidden);
    });
    languageOptions.addEventListener('change', updateLanguageButton);

    document.addEventListener('click', event => {
      if (!controls.format.contains(event.target)) {
        setFormatOpen(false);
      }
      if (!controls.language.contains(event.target)) {
        setLanguageOpen(false);
      }
    });

    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;

      if (!individualOptions.hidden) {
        individualOptions.hidden = true;
        // Returning focus must not immediately reopen the list.
        suppressIndividualFocusOpen = true;
        controls.individual.focus();
        suppressIndividualFocusOpen = false;
        event.preventDefault();
      } else if (!formatOptions.hidden) {
        setFormatOpen(false);
        formatToggle.focus();
        event.preventDefault();
      } else if (!languageOptions.hidden) {
        setLanguageOpen(false);
        languageToggle.focus();
        event.preventDefault();
      }
    });

    /* Show the correct count if the browser restores checked format boxes. */
    updateFormatButton();

    /* Prepare the individual dropdown using the shared data. */
    async function initialiseIndividualOptions() {
      const input = controls.individual;
      const originalPlaceholder = input.placeholder;

      input.disabled = true;
      input.placeholder = 'Loading individuals…';

      const loadedIndividuals = await window.OEBardIndividualsReady;

      if (!loadedIndividuals) {
        input.placeholder = 'Individuals could not be loaded';
        return;
      }

      individuals = loadedIndividuals;
      input.placeholder = originalPlaceholder;
      input.disabled = false;
    }

    updateFilters();
    initialiseIndividualOptions();
    loadLanguageOptions();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialiseFilters, { once: true });
  } else {
    initialiseFilters();
  }
})();