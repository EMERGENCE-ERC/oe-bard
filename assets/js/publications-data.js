async function loadPublications() {
  try {
    const response = await fetch('./assets/data/publications.csv');

    if (!response.ok) {
      throw new Error(`Could not load publications.csv: ${response.status}`);
    }

    const csvText = await response.text();

    const result = Papa.parse(csvText, {
      header: true,
      skipEmptyLines: 'greedy'
    });

    if (result.errors.length > 0) {
      throw new Error(`CSV parsing error: ${result.errors[0].message}`);
    }

    if (!result.meta.fields.includes('publicationID')) {
      throw new Error('The CSV is missing the publicationID column.');
    }

    // Keep all original rows, grouped by publication ID.
    const publications = new Map();
    let rowsWithoutID = 0;

    for (const row of result.data) {
      const id = (row.publicationID || '').trim();

      if (!id) {
        rowsWithoutID++;
        continue;
      }

      if (!publications.has(id)) {
        publications.set(id, []);
      }

      publications.get(id).push(row);
    }

    console.log(
      `Loaded ${result.data.length} rows for ${publications.size} publications.`
    );

    if (rowsWithoutID > 0) {
      console.warn(`${rowsWithoutID} rows had no publicationID and were skipped.`);
    }

    return publications;
  } catch (error) {
    console.error('Could not load publications:', error);
    return null;
  }
}

// Other parts of the website can later wait for this data.
window.OEBardPublicationsReady = loadPublications();