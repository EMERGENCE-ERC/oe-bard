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
  } catch (error) {
    console.error('Could not display publication:', error);
    status.textContent = 'Publication data could not be loaded.';
  }
}

initialisePublicationPage();