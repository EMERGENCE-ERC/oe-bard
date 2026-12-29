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

initialisePublicationPage();