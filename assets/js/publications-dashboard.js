/* Display and export a timeline of the explorer's applied publication results. */

(() => {
  'use strict';

  function initialiseDashboard() {
    const listButton = document.getElementById('show-list-view');
    const dashboardButton = document.getElementById('show-dashboard-view');
    const listPanel = document.getElementById('publication-list-panel');
    const dashboardPanel = document.getElementById('dashboard-panel');
    const interval = document.getElementById('timeline-interval');
    const split = document.getElementById('timeline-split');
    const status = document.getElementById('timeline-status');
    const chartContainer = document.getElementById('timeline-chart-container');
    const canvas = document.getElementById('timeline-chart');
    const exportButton = document.getElementById('export-timeline-png');
    const exportStatus = document.getElementById('timeline-export-status');
    const table = document.getElementById('timeline-table');
    const tableHead = table?.querySelector('thead tr');
    const tableBody = table?.querySelector('tbody');

    if ([listButton, dashboardButton, listPanel, dashboardPanel, interval,
      split, status, chartContainer, canvas, exportButton, exportStatus,
      table, tableHead, tableBody].some(element => !element)) {
      console.error('The dashboard is missing one or more elements.');
      return;
    }

    let chart = null;
    let chartLibraryPromise = null;
    let renderVersion = 0;
    let dirty = true;
    const allCategories = {};
    let exporting = false;
    const colors = ['#0072b2', '#d55e00', '#009e73', '#cc79a7', '#e69f00', '#56b4e9', '#000000', '#6b4c9a'];
    const restColor = '#777777';

    /* Load Chart.js only when a timeline is first needed. */
    function loadChartLibrary() {
      if (window.Chart) return Promise.resolve();
      if (chartLibraryPromise) return chartLibraryPromise;

      chartLibraryPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js';
        script.onload = () => {
          if (window.Chart) {
            resolve();
          } else {
            script.remove();
            reject(new Error('Chart.js did not initialise.'));
          }
        };
        script.onerror = () => {
          script.remove();
          reject(new Error('Chart.js could not be loaded.'));
        };
        document.head.appendChild(script);
      }).catch(error => {
        chartLibraryPromise = null;
        throw error;
      });

      return chartLibraryPromise;
    }

    function showView(showDashboard) {
      listPanel.hidden = showDashboard;
      dashboardPanel.hidden = !showDashboard;
      listButton.classList.toggle('current', !showDashboard);
      dashboardButton.classList.toggle('current', showDashboard);
      listButton.setAttribute('aria-pressed', String(!showDashboard));
      dashboardButton.setAttribute('aria-pressed', String(showDashboard));

      if (showDashboard && dirty) renderTimeline();
      if (!showDashboard) renderVersion++;
    }

    /* Count each distinct category only once per publication. */
    function categoriesForPublication(rows, category) {
      const values = new Set();
      for (const row of rows) {
        const value = (row[category] || '').trim();
        if (value) values.add(value);
      }
      if (values.size === 0) values.add('');
      return values;
    }

    /* Use the applied category filters, or every value in the export. */
    function categoriesForTimeline(publications, category, filters) {
      if (!allCategories[category]) {
        const values = new Set();
        for (const rows of publications.values()) {
          for (const value of categoriesForPublication(rows, category)) {
            values.add(value);
          }
        }
        allCategories[category] = [...values].sort((a, b) => {
          if (a === '') return b === '' ? 0 : 1;
          if (b === '') return -1;
          return a.localeCompare(b);
        });
      }

      const selected = filters[category];
      return selected.length ? [...selected] : allCategories[category].slice();
    }

    function makeTimeline(entries, publications) {
      const filters = window.ExplorerFilters.getState();
      const byDecade = interval.value === 'decade';
      const category = split.value === 'none' ? null : split.value;
      const labels = [];
      const periods = [];
      let withoutYear = 0;
      let outsideRange = 0;

      /* Use the applied date range within the timeline's overall bounds. */
      const firstYear = Math.max(1786, Number(filters.dateFrom || 1786));
      const lastYear = Math.min(1914, Number(filters.dateTo || 1914));

      if (firstYear <= lastYear) {
        if (byDecade) {
          const firstDecade = Math.floor(firstYear / 10) * 10;
          const lastDecade = Math.floor(lastYear / 10) * 10;

          for (let decade = firstDecade; decade <= lastDecade; decade += 10) {
            const start = Math.max(decade, firstYear);
            const end = Math.min(decade + 9, lastYear);
            periods.push(decade);

            if (start === decade && end === decade + 9) {
              labels.push(`${decade}s`);
            } else if (start === end) {
              labels.push(String(start));
            } else {
              labels.push(`${start}–${end}`);
            }
          }
        } else {
          for (let year = firstYear; year <= lastYear; year++) {
            periods.push(year);
            labels.push(String(year));
          }
        }
      }

      const periodIndexes = new Map(periods.map((period, index) => [period, index]));
      const keys = category
        ? categoriesForTimeline(publications, category, filters)
        : [null];
      const series = keys.map(key => ({
        key,
        label: key === null ? 'Publications' : key || 'Not specified',
        values: periods.map(() => 0)
      }));
      const seriesByKey = new Map(series.map(item => [item.key, item]));

      for (const [id, rows] of entries) {
        const year = window.OEBardPublicationList.publicationYear(id);
        if (year === null) {
          withoutYear++;
          continue;
        }
        if (year < 1786 || year > 1914) {
          outsideRange++;
          continue;
        }
        if (year < firstYear || year > lastYear) continue;

        const period = byDecade ? Math.floor(year / 10) * 10 : year;
        const index = periodIndexes.get(period);

        if (category) {
          for (const value of categoriesForPublication(rows, category)) {
            const item = seriesByKey.get(value);
            if (item) item.values[index]++;
          }
        } else {
          series[0].values[index]++;
        }
      }
      return { labels, series, withoutYear, outsideRange };
    }

    /* Rank categories and combine less frequent ones for the chart. */
    function prepareSeries(series, bySplit) {
      if (!bySplit) {
        return { chartSeries: series, tableSeries: series, grouped: false };
      }

      const ranked = series.map(item => ({
        ...item,
        total: item.values.reduce((sum, value) => sum + value, 0)
      })).sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));

      if (ranked.length <= 8) {
        return { chartSeries: ranked, tableSeries: ranked, grouped: false };
      }

      const top = ranked.slice(0, 7);
      const remaining = ranked.slice(7);
      const rest = {
        label: 'Rest',
        isRest: true,
        values: remaining[0].values.map((_, index) =>
          remaining.reduce((sum, item) => sum + item.values[index], 0)
        )
      };

      return {
        chartSeries: [...top, rest],
        tableSeries: [...ranked, rest],
        grouped: true
      };
    }

    /* The table retains the individual categories included in Rest. */
    function renderTable(labels, series) {
      tableHead.replaceChildren();
      tableBody.replaceChildren();

      const periodHeading = document.createElement('th');
      periodHeading.scope = 'col';
      periodHeading.textContent = 'Period';
      tableHead.appendChild(periodHeading);

      for (const item of series) {
        const heading = document.createElement('th');
        heading.scope = 'col';
        heading.textContent = item.label;
        tableHead.appendChild(heading);
      }

      labels.forEach((label, index) => {
        const row = document.createElement('tr');
        const periodCell = document.createElement('th');
        periodCell.scope = 'row';
        periodCell.textContent = label;
        row.appendChild(periodCell);
        for (const item of series) {
          const countCell = document.createElement('td');
          countCell.textContent = String(item.values[index]);
          row.appendChild(countCell);
        }
        tableBody.appendChild(row);
      });
    }

    async function renderTimeline() {
      const version = ++renderVersion;
      exportButton.disabled = true;
      exportStatus.textContent = '';
      status.textContent = 'Loading timeline…';

      try {
        const [publications] = await Promise.all([
          window.OEBardPublicationsReady,
          window.OEBardIndividualsReady
        ]);
        if (version !== renderVersion || dashboardPanel.hidden) return;
        if (!publications || !window.ExplorerPublicationResults ||
            !window.OEBardPublicationList || !window.ExplorerFilters) {
          throw new Error('Publication results are not available.');
        }

        const entries = window.ExplorerPublicationResults.getEntries();
        const { labels, series, withoutYear, outsideRange } = makeTimeline(entries, publications);
        let omitted = '';
        if (withoutYear) {
          omitted += ` ${withoutYear} publication${withoutYear === 1 ? '' : 's'} without a valid year in the ID could not be plotted.`;
        }
        if (outsideRange) {
          omitted += ` ${outsideRange} publication${outsideRange === 1 ? '' : 's'} outside 1786–1914 could not be plotted.`;
        }

        if (labels.length === 0) {
          if (chart) chart.destroy();
          chart = null;
          chartContainer.hidden = true;
          table.hidden = true;
          status.textContent = 'The applied date range does not overlap 1786–1914.';
          dirty = false;
          return;
        }

        if (series.length === 0) {
          if (chart) chart.destroy();
          chart = null;
          chartContainer.hidden = true;
          table.hidden = true;
          status.textContent = `No categories are available in the publication data.${omitted}`;
          dirty = false;
          return;
        }

        const bySplit = split.value !== 'none';
        const { chartSeries, tableSeries, grouped } = prepareSeries(series, bySplit);
        renderTable(labels, tableSeries);
        table.hidden = false;
        chartContainer.hidden = false;
        try {
          await loadChartLibrary();
        } catch (error) {
          if (version !== renderVersion || dashboardPanel.hidden) return;
          console.error('Could not load the timeline chart:', error);
          chartContainer.hidden = true;
          status.textContent = `The chart could not be loaded. The data table is available below.${omitted}`;
          dirty = true;
          return;
        }
        if (version !== renderVersion || dashboardPanel.hidden) return;

        if (chart) chart.destroy();
        chart = null;
        chart = new window.Chart(canvas, {
          type: bySplit ? 'line' : 'bar',
          data: {
            labels,
            datasets: chartSeries.map((item, index) => ({
              label: item.label,
              data: item.values,
              backgroundColor: item.isRest ? restColor : colors[index],
              borderColor: item.isRest ? restColor : colors[index],
              borderWidth: 2,
              pointRadius: bySplit ? 2 : 0,
              tension: 0
            }))
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: bySplit } },
            scales: {
              x: { title: { display: true, text: interval.value === 'decade' ? 'Decade' : 'Year' } },
              y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'Publications' } }
            }
          }
        });
        const explanation = split.value === 'language'
          ? ' A publication with multiple languages is counted once in each displayed language.'
          : split.value === 'format'
            ? ' A publication with multiple formats is counted once in each displayed format.'
            : '';
        const groupingExplanation = grouped
          ? ' The chart shows the seven most frequent categories; Rest sums the remaining categories. Individual categories and their Rest total are shown in the table.'
          : '';
        status.textContent = `${entries.length} matching publication${entries.length === 1 ? '' : 's'}.${omitted}${explanation}${groupingExplanation}`;
        dirty = false;
        exportButton.disabled = exporting;
      } catch (error) {
        if (version !== renderVersion || dashboardPanel.hidden) return;
        console.error('Could not prepare the timeline:', error);
        chartContainer.hidden = true;
        table.hidden = true;
        status.textContent = 'The timeline could not be loaded.';
        dirty = true;
      }
    }

    /* Render a separate 3600 × 1800 PNG on a white background. */
    async function exportTimeline() {
      if (!chart || dirty || exporting) return;
      exporting = true;
      exportButton.disabled = true;
      exportStatus.textContent = 'Preparing PNG…';
      let exportChart = null;

      try {
        const exportCanvas = document.createElement('canvas');
        exportCanvas.width = 1200;
        exportCanvas.height = 600;
        const splitValue = split.value;
        const bySplit = splitValue !== 'none';
        const byDecade = interval.value === 'decade';
        const datasets = chart.data.datasets.map((dataset, index) => ({
          label: dataset.label,
          data: [...dataset.data],
          backgroundColor: dataset.backgroundColor,
          borderColor: dataset.borderColor,
          borderWidth: dataset.borderWidth,
          pointRadius: dataset.pointRadius,
          tension: dataset.tension,
          hidden: !chart.isDatasetVisible(index)
        }));
        const whiteBackground = {
          id: 'exportWhiteBackground',
          beforeDraw(exportedChart) {
            const context = exportedChart.ctx;
            context.save();
            context.fillStyle = '#ffffff';
            context.fillRect(0, 0, exportedChart.width, exportedChart.height);
            context.restore();
          }
        };

        exportChart = new window.Chart(exportCanvas, {
          type: bySplit ? 'line' : 'bar',
          data: { labels: [...chart.data.labels], datasets },
          plugins: [whiteBackground],
          options: {
            responsive: false,
            animation: false,
            devicePixelRatio: 3,
            events: [],
            plugins: { legend: { display: bySplit } },
            scales: {
              x: { title: { display: true, text: byDecade ? 'Decade' : 'Year' } },
              y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'Publications' } }
            }
          }
        });

        const blob = await new Promise((resolve, reject) => {
          exportCanvas.toBlob(result => {
            if (result) resolve(result);
            else reject(new Error('The PNG could not be created.'));
          }, 'image/png');
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `oe-bard-timeline-${byDecade ? 'decade' : 'year'}${bySplit ? `-${splitValue}` : ''}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        exportStatus.textContent = 'PNG download started.';
      } catch (error) {
        console.error('Could not export the timeline:', error);
        exportStatus.textContent = 'The PNG could not be exported.';
      } finally {
        if (exportChart) exportChart.destroy();
        exporting = false;
        exportButton.disabled = !chart || dirty;
      }
    }

    listButton.addEventListener('click', () => showView(false));
    dashboardButton.addEventListener('click', () => showView(true));
    interval.addEventListener('change', () => {
      dirty = true;
      if (!dashboardPanel.hidden) renderTimeline();
    });
    split.addEventListener('change', () => {
      dirty = true;
      if (!dashboardPanel.hidden) renderTimeline();
    });
    exportButton.addEventListener('click', exportTimeline);
    document.addEventListener('publications:results-change', () => {
      dirty = true;
      if (!dashboardPanel.hidden) renderTimeline();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialiseDashboard, { once: true });
  } else {
    initialiseDashboard();
  }
})();