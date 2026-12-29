/* Shared publication date helpers. */
window.OEBardPublicationDates = (() => {
  /* Read the first non-empty value from a publication's rows. */
  function firstValue(rows, field) {
    const row = rows.find item => (item[field] || '').trim());
    return row ? row[field].trim() : '';
  }

/* Extract the year from an ID such as P1880.001. */
function publicationYear(id) {
  const match = id.match(/^P(\d{4})(?!\d)/);
  return match ? Number(match[1]) : null;
}

/* Read the ID year and any valid month and day from publicationDate. */
function publicationDateParts(id, rows) {
  const year = publicationYear(id);
  const date = firstValue(rows, 'publicationDate');

  if (year === null) {
    return { year: null, month: null, day: null };
  }

  /* Recognise YYYY-MM and YYYY-MM-DD. */
  const match = date.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);

  if (!match || Number(match[1]) !== year) {
    return { year, month: null, day: null };
  }

  const month = Number(match[2]);
  const day = match[3] ? Number(match[3]) : null;

  if (month < 1 || month > 12) {
    return { year, month: null, day: null };
  }

  if (day !== null) {
    const checkedDate = new Date(0);
    checkedDate.setUTCFullYear(year, month - 1, day);

    /* If the day is invalid, keep the valid year and month. */
    if (
      checkedDate.getUTCFullYear() !== year ||
      checkedDate.getUTCMonth() !== month - 1 ||
      checkedDate.getUTCDate() !== day
    ) {
      return { year, month, day: null };
    }
  }

  return { year, month, day };
}

/* Compare two publication entries by year, month and day. */
function comparePublicationDates(firstEntry, secondEntry, descending = false) {
  const [firstId, firstRows] = firstEntry;
  const [secondId, secondRows] = secondEntry;

  const first = publicationDateParts(firstId, firstRows);
  const second = publicationDateParts(secondId, secondRows);

  /* Publications without a usable ID year always come last. */
  if (first.year === null && second.year === null) return 0;
  if (first.year === null) return 1;
  if (second.year === null) return -1;

  if (first.year !== second.year) {
    return descending
      ? second.year - first.year
      : first.year - second.year;
  }

  /* Within a year, year-only dates come first. */
  if (first.month === null && second.month === null) return 0;
  if (first.month === null) return -1;
  if (second.month === null) return 1;

  if (first.month !== second.month) {
    return descending
      ? second.month - first.month
      : first.month - second.month;
  }

  /* Within a month, month-only dates come first. */
  if (first.day === null && second.day === null) return 0;
  if (first.day === null) return -1;
  if (second.day === null) return 1;

  return descending
    ? second.day - first.day
    : first.day - second.day;
}

  return { publicationYear, comparePublicationDates };
})();

