/* Load the publication identified in the URL. */
async function initialisePublicationPage() {
  const status = document.getElementById('publication-status');
  const details = document.getElementById('publication-details');
  const params = new URLSearchParams(window.location.search);
  const id = (params.get('id') || '').trim();

  if (!id) {
    status.textContent = 'No publication ID was provided.';
    return;
  }

  try {
    const publications = await window.OEBardPublicationsReady;

    if (!publications) {
      status.textContent = 'Publication data could not be loaded.';
      return;
    }

    const rows = publications.get(id);

    if (!rows) {
      status.textContent = `Publication ${id} was not found.`;
      return;
    }

    /* Use the first non-empty title from the grouped rows. */
    const titleRow = rows.find(row => (row.title || '').trim());
    const title = titleRow ? titleRow.title.trim() : 'Untitled publication';

    document.getElementById('publication-id').textContent = id;
    document.getElementById('publication-title').textContent = title;

    status.hidden = true;
    details.hidden = false;
    document.title = `${id} | OE-BaRD`;

    renderPublicationDetails(rows);

    renderDigitalVersions(rows);

    renderBibliographyIds(rows);

    renderEdition(rows);

        /* Use IDs as a fallback if individual names cannot be loaded. */
    let individuals = null;

    try {
      individuals = await window.OEBardIndividualsReady;
    } catch (error) {
      console.warn('Could not load individual names:', error);
    }

    renderPublicationPeople(rows, individuals);

  } catch (error) {
    console.error('Could not display publication:', error);
    status.textContent = 'Publication data could not be loaded.';
  }
}

/* Show each credited person once per role, in export order. */
function renderPublicationPeople(rows, individuals) {
  const container = document.getElementById('publication-people');
  const names = new Map(
    (individuals || []).map(person => [person.id, person.name])
  );

  const roles = [
    { field: 'authorID', singular: 'Author', plural: 'Authors' },
    { field: 'editorID', singular: 'Editor', plural: 'Editors' },
    { field: 'translatorID', singular: 'Translator', plural: 'Translators' },
    { field: 'contributorID', singular: 'Contributor', plural: 'Contributors' }
  ];

  container.replaceChildren();

  for (const role of roles) {
    const ids = new Set();

    for (const row of rows) {
      const id = (row[role.field] || '').trim();
      if (id) ids.add(id);
    }

    if (ids.size === 0) continue;

    const label = document.createElement('dt');
    label.textContent = ids.size === 1 ? role.singular : role.plural;

    const value = document.createElement('dd');

    for (const [index, id] of Array.from(ids).entries()) {
      if (index > 0) {
        value.appendChild(document.createTextNode(', '));
      }

      const link = document.createElement('a');
      link.href = `./bio.html?id=${encodeURIComponent(id)}`;
      link.textContent = names.get(id) || `[${id}]`;
      value.appendChild(link);
    }

    container.append(label, value);
  }
}

/* Show format, language, notices and notes. */
function renderPublicationDetails(rows) {
  const metadata = document.getElementById('publication-metadata');
  const notices = document.getElementById('publication-notices');
  const notes = document.getElementById('publication-notes');

  metadata.replaceChildren();
  notices.replaceChildren();
  notes.replaceChildren();

  /* Collect distinct non-empty values in export order. */
  function valuesFor(field) {
    return Array.from(new Set(
      rows.map(row => (row[field] || '').trim()).filter(Boolean)
    ));
  }

  for (const field of [
    { key: 'format', label: 'Format' },
    { key: 'language', label: 'Language' }
  ]) {
    const values = valuesFor(field.key);
    if (values.length === 0) continue;

    const label = document.createElement('dt');
    label.textContent = field.label;

    const value = document.createElement('dd');
    value.textContent = values.join(', ');

    metadata.append(label, value);
  }

  /* Add an italic notice when its condition is met. */
  function addNotice(text) {
    const paragraph = document.createElement('p');
    const italic = document.createElement('em');
    italic.textContent = text;
    paragraph.appendChild(italic);
    notices.appendChild(paragraph);
  }

  if (valuesFor('mainSubjectOE').some(value => value.toLowerCase() === 'no')) {
    addNotice('Main subject is not Old English (see Notes)');
  }

  if (valuesFor('isArtisticEngagement').some(value => value.toLowerCase() === 'true')) {
    addNotice('This publication is classified as an artistic engagement (see Notes)');
  }

  const noteValues = valuesFor('notes');

  if (noteValues.length > 0) {
    const label = document.createElement('dt');
    label.textContent = 'Notes';
    notes.appendChild(label);

    for (const text of noteValues) {
      const value = document.createElement('dd');
      value.textContent = text;
      value.style.whiteSpace = 'pre-wrap';
      notes.appendChild(value);
    }
  }
}

function renderDigitalVersions(rows) {
  const container = document.getElementById('publication-digital-versions');
  container.replaceChildren();

  const urls = [...new Set(
    rows.map(row => (row.digitalVersion || '').trim()).filter(Boolean)
  )];

  if (urls.length === 0) return;

  const label = document.createElement('dt');
  label.textContent = urls.length === 1 ? 'Digital version' : 'Digital versions';
  container.appendChild(label);

  urls.forEach(value => {
    const detail = document.createElement('dd');

    try {
      const url = new URL(value);

      if (url.protocol === 'http:' || url.protocol === 'https:') {
        const link = document.createElement('a');
        link.href = url.href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = value;
        detail.appendChild(link);
      } else {
        detail.textContent = value;
      }
    } catch {
      detail.textContent = value;
    }

    container.appendChild(detail);
  });
}

function renderBibliographyIds(rows) {
  const container = document.getElementById('publication-bibliography-ids');
  container.replaceChildren();

  const sources = [
    { field: 'greenfieldRobinsonID', name: 'Greenfield & Robinson' },
    { field: 'kennedyID', name: 'Kennedy' },
    { field: 'remleyID', name: 'Remley' }
  ];

  const references = sources.flatMap(source => {
    const ids = [...new Set(
      rows.map(row => (row[source.field] || '').trim()).filter(Boolean)
    )];

    if (ids.length === 0) return [];

    const label = ids.length === 1 ? 'no.' : 'nos.';
    return [`${source.name}, ${label} ${ids.join(', ')}`];
  });

  if (references.length === 0) return;

  const label = document.createElement('dt');
  label.textContent = 'Other bibliography IDs';

  const detail = document.createElement('dd');
  detail.textContent = references.join('; ');

  container.append(label, detail);
}

function renderEdition(rows) {
  const container = document.getElementById('publication-edition');
  container.replaceChildren();

  const statements = [...new Set(
    rows.map(row => (row.editionStatement || '').trim()).filter(Boolean)
  )];

  const publicationIds = [...new Set(
    rows.map(row => (row.isSubsequentEditionOf || '').trim()).filter(Boolean)
  )];

  if (statements.length === 0 && publicationIds.length === 0) return;

  const label = document.createElement('dt');
  label.textContent = 'Edition';

  const detail = document.createElement('dd');

  if (statements.length > 0) {
    detail.append(document.createTextNode(statements.join('; ')));
  }

  if (statements.length > 0 && publicationIds.length > 0) {
    detail.append(document.createTextNode(' of '));
  }

  publicationIds.forEach((id, index) => {
    if (index > 0) detail.append(document.createTextNode(', '));

    const link = document.createElement('a');
    link.href = `./pub.html?id=${encodeURIComponent(id)}`;
    link.textContent = id;
    detail.appendChild(link);
  });

  container.append(label, detail);
}

initialisePublicationPage();