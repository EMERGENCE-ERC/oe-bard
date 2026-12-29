/* Display a timeline of the explorer's applied publication results. */

(() => {
  'use strict';

  function initialiseDashboard() {
    const listButton = document.getElementById('show-list-view');
    const dashboardButton = document.getElementById('show-dashboard-view');
    const listPanel = document.getElementById('publication-list-panel');
    const dashboardPanel = document.getElementById('dashboard-panel');
    const interval = document.getElementById('timeline-interval');
    const status = document.getElementById('timeline-status');
    const chartContainer = document.getElementById('timeline-chart-container');
    const canvas = document.getElementById('timeline-chart');
    const table = document.getElementById('timeline-table');
    const tableBody = table?.querySelector('tbody');

    if ([listButton, dashboardButton, listPanel, dashboardPanel, interval,
      status, chartContainer, canvas, table, tableBody].some(element => !element)) {
      console.error('The dashboard is missing one or more elements.');
      return;
    }

    let chart = null;
    let chartLibraryPromise = null;
    let renderVersion = 0;
    let dirty = true;

    /* Load Chart.js only when a non-empty timeline is first needed. */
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

    function makeTimeline(entries) {
      const counts = new Map();
      let withoutYear = 0;
      const byDecade = interval.value === 'decade';

      for (const [id] of entries) {
        const year = window.OEBardPublicationList.publicationYear(id);
        if (year === null) {
          withoutYear++;
          continue;
        }
        const period = byDecade ? Math.floor(year / 10) * 10 : year;
        counts.set(period, (counts.get(period) || 0) + 1);
      }

      const periods = [...counts.keys()].sort((a, b) => a - b);
      if (!periods.length) return { labels: [], values: [], withoutYear };

      const labels = [];
      const values = [];
      const step = byDecade ? 10 : 1;
      for (let period = periods[0]; period <= periods[periods.length - 1]; period += step) {
        labels.push(byDecade ? `${period}–${period + 9}` : String(period));
        values.push(counts.get(period) || 0);
      }
      return { labels, values, withoutYear };
    }

    function renderTable(labels, values) {
      tableBody.replaceChildren();
      labels.forEach((label, index) => {
        const row = document.createElement('tr');
        const periodCell = document.createElement('th');
        const countCell = document.createElement('td');
        periodCell.scope = 'row';
        periodCell.textContent = label;
        countCell.textContent = String(values[index]);
        row.append(periodCell, countCell);
        tableBody.appendChild(row);
      });
    }

    async function renderTimeline() {
      const version = ++renderVersion;
      status.textContent = 'Loading timeline…';

      try {
        const [publications] = await Promise.all([
          window.OEBardPublicationsReady,
          window.OEBardIndividualsReady
        ]);
        if (version !== renderVersion || dashboardPanel.hidden) return;
        if (!publications || !window.ExplorerPublicationResults ||
            !window.OEBardPublicationList) {
          throw new Error('Publication results are not available.');
        }

        const entries = window.ExplorerPublicationResults.getEntries();
        const { labels, values, withoutYear } = makeTimeline(entries);
        renderTable(labels, values);
        table.hidden = labels.length === 0;

        const omitted = withoutYear
          ? ` ${withoutYear} publication${withoutYear === 1 ? '' : 's'} without a valid year in the ID could not be plotted.`
          : '';

        if (labels.length === 0) {
          if (chart) chart.destroy();
          chart = null;
          chartContainer.hidden = true;
          status.textContent = entries.length === 0
            ? 'No publications match the applied filters.'
            : `No matching publications have a valid year in their ID.${omitted}`;
          dirty = false;
          return;
        }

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
        chart = new window.Chart(canvas, {
          type: 'bar',
          data: {
            labels,
            datasets: [{
              label: 'Publications',
              data: values,
              backgroundColor: '#375f7d'
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: { title: { display: true, text: interval.value === 'decade' ? 'Decade' : 'Year' } },
              y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'Publications' } }
            }
          }
        });
        status.textContent = `${entries.length} matching publication${entries.length === 1 ? '' : 's'}.${omitted}`;
        dirty = false;
      } catch (error) {
        if (version !== renderVersion || dashboardPanel.hidden) return;
        console.error('Could not prepare the timeline:', error);
        chartContainer.hidden = true;
        table.hidden = true;
        status.textContent = 'The timeline could not be loaded.';
        dirty = true;
      }
    }

    listButton.addEventListener('click', () => showView(false));
    dashboardButton.addEventListener('click', () => showView(true));
    interval.addEventListener('change', () => {
      dirty = true;
      if (!dashboardPanel.hidden) renderTimeline();
    });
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