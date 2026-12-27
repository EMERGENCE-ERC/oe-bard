async function displayPublications() {
  const status = document.getElementById('publication-list-status');
  const list = document.getElementById('publication-list');

  const publications = await window.OEBardPublicationsReady;

  if (!publications) {
    status.textContent = 'Publications could not be loaded.';
    return;
  }

  if (publications.size === 0) {
    status.textContent = 'No publications were found.';
    return;
  }

  // For now, show the first 50 publications in export order.
  const preview = Array.from(publications.entries()).slice(0, 50);

  for (const [id, rows] of preview) {
    // Find the first non-empty value for a field in this publication's rows.
    function firstValue(field) {
      const row = rows.find(item => (item[field] || '').trim());
      return row ? row[field].trim() : '';
    }

    const title = firstValue('title') || 'Untitled publication';
    const date = firstValue('publicationDate') || 'Date unknown';

    const item = document.createElement('li');
    item.textContent = `${title} (${date}) — ${id}`;
    list.appendChild(item);
  }

  status.textContent =
    `Showing ${preview.length} of ${publications.size} publications. ` +
    'Filters are not connected yet.';
}

displayPublications();