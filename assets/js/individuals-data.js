/* Load individuals for the filters and publication pages. */
async function loadIndividualsData() {
  try {
    const response = await fetch('./assets/data/individuals_basic.csv');

    if (!response.ok) {
      throw new Error(`Could not load the CSV (HTTP ${response.status}).`);
    }

    const csvText = await response.text();
    const result = Papa.parse(csvText, {
      header: true,
      skipEmptyLines: 'greedy'
    });

    if (result.errors.length > 0) {
      throw new Error(`CSV parsing error: ${result.errors[0].message}`);
    }

    const requiredColumns = ['Name', 'individualID', 'sexOrGender'];
    const missingColumns = requiredColumns.filter(
      column => !result.meta.fields.includes(column)
    );

    if (missingColumns.length > 0) {
      throw new Error(`Missing CSV columns: ${missingColumns.join(', ')}`);
    }

    const seenIds = new Set();

    const individuals = result.data.map((row, index) => {
      const id = (row.individualID || '').trim();
      const name = (row.Name || '').trim();
      const sexOrGender = (row.sexOrGender || '').trim();

      if (!id || !name) {
        throw new Error(`Missing ID or name in record ${index + 1}.`);
      }

      if (seenIds.has(id)) {
        throw new Error(`Duplicate individual ID: ${id}`);
      }

      seenIds.add(id);
      return { id, name, sexOrGender };
    });

    if (individuals.length === 0) {
      throw new Error('The individuals CSV contains no records.');
    }

    individuals.sort((a, b) => a.name.localeCompare(b.name));

    console.log(`Loaded ${individuals.length} individuals.`);
    return individuals;
  } catch (error) {
    console.error('Could not load individuals:', error);
    return null;
  }
}

window.OEBardIndividualsReady = loadIndividualsData();