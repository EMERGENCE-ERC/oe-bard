/* Display and export a timeline and pie chart of applied publication results. */

(() => {
  'use strict';

  function initialiseDashboard() {
    const listButton = document.getElementById('show-list-view');
    const mapButton = document.getElementById('show-map-view');
    const dashboardButton = document.getElementById('show-dashboard-view');
    const listPanel = document.getElementById('publication-list-panel');
    const mapPanel = document.getElementById('map-panel');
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
    const pieSplit = document.getElementById('pie-split');
    const pieStatus = document.getElementById('pie-status');
    const pieContainer = document.getElementById('pie-chart-container');
    const pieCanvas = document.getElementById('pie-chart');
    const pieExportButton = document.getElementById('export-pie-png');
    const pieExportStatus = document.getElementById('pie-export-status');
    const pieTable = document.getElementById('pie-table');
    const pieTableBody = pieTable?.querySelector('tbody');

    if ([listButton, mapButton, dashboardButton, listPanel, mapPanel, dashboardPanel, interval,
      split, status, chartContainer, canvas, exportButton, exportStatus,
      table, tableHead, tableBody, pieSplit, pieStatus, pieContainer,
      pieCanvas, pieExportButton, pieExportStatus, pieTable, pieTableBody]
      .some(element => !element)) {
      console.error('The dashboard is missing one or more elements.');
      return;
    }

    let chart = null;
    let pieChart = null;
    let chartLibraryPromise = null;
    let timelineVersion = 0;
    let pieVersion = 0;
    let timelineDirty = true;
    let pieDirty = true;
    let exporting = false;
    let pieExporting = false;
    const allCategories = {};
    const colors = ['#0072b2', '#d55e00', '#009e73', '#cc79a7', '#e69f00', '#56b4e9', '#000000', '#6b4c9a'];
    const restColor = '#777777';
    const genderCategories = ['Male', 'Female', 'Mixed', 'Unknown', 'Unspecified'];
    const individualRoles = ['authorID', 'editorID', 'translatorID', 'contributorID'];

    /* Load Chart.js only when a dashboard chart is first needed. */
    function loadChartLibrary() {
      if (window.Chart) return Promise.resolve();
      if (chartLibraryPromise) return chartLibraryPromise;
      chartLibraryPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js';
        script.onload = () => {
          if (window.Chart) resolve();
          else {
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

    function showView(view) {
      const showList = view === 'list';
      const showMap = view === 'map';
      const showDashboard = view === 'dashboard';

      listPanel.hidden = !showList;
      mapPanel.hidden = !showMap;
      dashboardPanel.hidden = !showDashboard;

      listButton.classList.toggle('current', showList);
      mapButton.classList.toggle('current', showMap);
      dashboardButton.classList.toggle('current', showDashboard);

      listButton.setAttribute('aria-pressed', String(showList));
      mapButton.setAttribute('aria-pressed', String(showMap));
      dashboardButton.setAttribute('aria-pressed', String(showDashboard));

      if (showDashboard) {
        if (timelineDirty) renderTimeline();
        if (pieDirty) renderPie();
      } else {
        timelineVersion++;
        pieVersion++;
      }
    }

    /* Assign one sex-or-gender category using every linked individual. */
    function sexOrGenderForPublication(rows, individualsById, issues) {
      const ids = new Set();
      for (const row of rows) {
        for (const role of individualRoles) {
          const id = (row[role] || '').trim();
          if (id) ids.add(id);
        }
      }
      const values = new Set();
      for (const id of ids) {
        const person = individualsById.get(id);
        if (!person) {
          issues.missingIds.add(id);
          values.add('Unspecified');
          continue;
        }
        const value = (person.sexOrGender || '').trim().toLowerCase();
        if (value === 'male') values.add('Male');
        else if (value === 'female') values.add('Female');
        else if (value === 'unknown') values.add('Unknown');
        else if (value === '') values.add('Unspecified');
        else {
          issues.unrecognisedValues.add(value);
          values.add('Unspecified');
        }
      }
      if (values.size === 0) return 'Unspecified';
      if (values.size > 1) return 'Mixed';
      return values.values().next().value;
    }

    /* Count each distinct language or format only once per publication. */
    function categoriesForPublication(rows, category, individualsById, issues) {
      if (category === 'sexOrGender') {
        return new Set([sexOrGenderForPublication(rows, individualsById, issues)]);
      }
      const values = new Set();
      for (const row of rows) {
        const value = (row[category] || '').trim();
        if (value) values.add(value);
      }
      if (values.size === 0) values.add('');
      return values;
    }

    /* Use applied language or format filters, or every value in the export. */
    function categoriesForChart(publications, category, filters) {
      if (category === 'sexOrGender') return genderCategories.slice();
      if (!allCategories[category]) {
        const values = new Set();
        for (const rows of publications.values()) {
          for (const value of categoriesForPublication(rows, category)) values.add(value);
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

    function makeIssues() {
      return { missingIds: new Set(), unrecognisedValues: new Set() };
    }

    function issueMessage(issues) {
      const messages = [];
      if (issues.missingIds.size) {
        messages.push(`${issues.missingIds.size} linked individual ID(s) not found in the individuals export were treated as Unspecified`);
      }
      if (issues.unrecognisedValues.size) {
        messages.push(`unrecognised sex-or-gender values (${[...issues.unrecognisedValues].join(', ')}) were treated as Unspecified`);
      }
      return messages.length ? ` Note: ${messages.join('; ')}.` : '';
    }

    function makeTimeline(entries, publications, individualsById) {
      const filters = window.ExplorerFilters.getState();
      const byDecade = interval.value === 'decade';
      const category = split.value === 'none' ? null : split.value;
      const labels = [];
      const periods = [];
      const issues = makeIssues();
      let withoutYear = 0;
      let outsideRange = 0;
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
            if (start === decade && end === decade + 9) labels.push(`${decade}s`);
            else if (start === end) labels.push(String(start));
            else labels.push(`${start}–${end}`);
          }
        } else {
          for (let year = firstYear; year <= lastYear; year++) {
            periods.push(year);
            labels.push(String(year));
          }
        }
      }
      const periodIndexes = new Map(periods.map((period, index) => [period, index]));
      const keys = category ? categoriesForChart(publications, category, filters) : [null];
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
          for (const value of categoriesForPublication(rows, category, individualsById, issues)) {
            const item = seriesByKey.get(value);
            if (item) item.values[index]++;
          }
        } else {
          series[0].values[index]++;
        }
      }
      return { labels, series, withoutYear, outsideRange, issues };
    }

    /* Omit zero-total categories, then rank and group them when needed. */
    function prepareSeries(series, bySplit) {
      if (!bySplit) return { chartSeries: series, tableSeries: series, grouped: false };
      const ranked = series.map(item => ({
        ...item,
        total: item.values.reduce((sum, value) => sum + value, 0)
      }))
        .filter(item => item.total > 0)
        .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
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
      rest.total = rest.values.reduce((sum, value) => sum + value, 0);
      return { chartSeries: [...top, rest], tableSeries: [...ranked, rest], grouped: true };
    }

    /* Keep the individual categories included in Rest in the timeline table. */
    function renderTimelineTable(labels, series) {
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
          const cell = document.createElement('td');
          cell.textContent = String(item.values[index]);
          row.appendChild(cell);
        }
        tableBody.appendChild(row);
      });
    }

    async function renderTimeline() {
      const version = ++timelineVersion;
      exportButton.disabled = true;
      exportStatus.textContent = '';
      status.textContent = 'Loading timeline…';
      try {
        const [publications, individuals] = await Promise.all([
          window.OEBardPublicationsReady,
          window.OEBardIndividualsReady
        ]);
        if (version !== timelineVersion || dashboardPanel.hidden) return;
        if (!publications || !window.ExplorerPublicationResults ||
            !window.OEBardPublicationList || !window.ExplorerFilters) {
          throw new Error('Publication results are not available.');
        }
        if (split.value === 'sexOrGender' && !individuals) {
          throw new Error('Individual data are not available.');
        }
        const individualsById = new Map((individuals || []).map(person => [person.id, person]));
        const entries = window.ExplorerPublicationResults.getEntries();
        const { labels, series, withoutYear, outsideRange, issues } =
          makeTimeline(entries, publications, individualsById);
        let omitted = '';
        if (withoutYear) {
          omitted += ` ${withoutYear} publication${withoutYear === 1 ? '' : 's'} without a valid year in the ID could not be plotted.`;
        }
        if (outsideRange) {
          omitted += ` ${outsideRange} publication${outsideRange === 1 ? '' : 's'} outside 1786–1914 could not be plotted.`;
        }
        if (labels.length === 0 || series.length === 0) {
          if (chart) chart.destroy();
          chart = null;
          chartContainer.hidden = true;
          table.hidden = true;
          status.textContent = labels.length === 0
            ? 'The applied date range does not overlap 1786–1914.'
            : `No categories are available in the publication data.${omitted}`;
          timelineDirty = false;
          return;
        }
        const bySplit = split.value !== 'none';
        const { chartSeries, tableSeries, grouped } = prepareSeries(series, bySplit);

        /* A split timeline may have no categories with plottable counts. */
        if (chartSeries.length === 0) {
          if (chart) chart.destroy();
          chart = null;
          chartContainer.hidden = true;
          table.hidden = true;
          status.textContent = `No category counts are available to plot for the selected date range.${omitted}${issueMessage(issues)}`;
          timelineDirty = false;
          return;
        }

        renderTimelineTable(labels, tableSeries);
        table.hidden = false;
        chartContainer.hidden = false;
        try {
          await loadChartLibrary();
        } catch (error) {
          if (version !== timelineVersion || dashboardPanel.hidden) return;
          console.error('Could not load the timeline chart:', error);
          chartContainer.hidden = true;
          status.textContent = `The chart could not be loaded. The data table is available below.${omitted}`;
          timelineDirty = true;
          return;
        }
        if (version !== timelineVersion || dashboardPanel.hidden) return;
        if (chart) chart.destroy();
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
            ? ' Each publication is assigned one format.'
            : split.value === 'sexOrGender'
              ? ' Each publication is assigned one category based on all linked individuals.'
              : '';
        const groupingExplanation = grouped
          ? ' The chart shows the seven most frequent categories; Rest sums the remaining categories. Individual categories and their Rest total are shown in the table.'
          : '';
        status.textContent = `${entries.length} matching publication${entries.length === 1 ? '' : 's'}.${omitted}${explanation}${groupingExplanation}${issueMessage(issues)}`;
        timelineDirty = false;
        exportButton.disabled = exporting;
      } catch (error) {
        if (version !== timelineVersion || dashboardPanel.hidden) return;
        console.error('Could not prepare the timeline:', error);
        chartContainer.hidden = true;
        table.hidden = true;
        status.textContent = 'The timeline could not be loaded. Check the browser console for details.';
        timelineDirty = true;
      }
    }

    /* Count all matching publications for the pie chart, including undated ones. */
    function makePieSeries(entries, publications, individualsById, category) {
      const filters = window.ExplorerFilters.getState();
      const issues = makeIssues();
      const keys = categoriesForChart(publications, category, filters);
      const series = keys.map(key => ({ key, label: key || 'Not specified', values: [0] }));
      const seriesByKey = new Map(series.map(item => [item.key, item]));
      for (const [, rows] of entries) {
        for (const value of categoriesForPublication(rows, category, individualsById, issues)) {
          const item = seriesByKey.get(value);
          if (item) item.values[0]++;
        }
      }
      return { series, issues };
    }

    function formatPercentage(count, total) {
      return total ? `${(count / total * 100).toFixed(1)}%` : '0.0%';
    }

    /* Use the same count and percentage labels on screen and in the PNG. */
    function pieLegendOptions(total) {
      return {
        position: 'right',
        onClick: () => {},
        labels: {
          generateLabels(currentChart) {
            const defaults = window.Chart.overrides.pie.plugins.legend.labels.generateLabels(currentChart);
            const data = currentChart.data.datasets[0].data;
            return defaults.map(item => ({
              ...item,
              text: `${item.text}: ${data[item.index]} (${formatPercentage(data[item.index], total)})`
            }));
          }
        }
      };
    }

    /* Show all individual category counts as well as any Rest subtotal. */
    function renderPieTable(series, total) {
      pieTableBody.replaceChildren();
      for (const item of series) {
        const row = document.createElement('tr');
        const name = document.createElement('th');
        name.scope = 'row';
        name.textContent = item.isRest ? 'Rest (subtotal)' : item.label;
        const count = document.createElement('td');
        count.textContent = String(item.total);
        const percentage = document.createElement('td');
        percentage.textContent = formatPercentage(item.total, total);
        row.append(name, count, percentage);
        pieTableBody.appendChild(row);
      }
    }

    async function renderPie() {
      const version = ++pieVersion;
      pieExportButton.disabled = true;
      pieExportStatus.textContent = '';
      pieStatus.textContent = 'Loading breakdown…';
      try {
        const [publications, individuals] = await Promise.all([
          window.OEBardPublicationsReady,
          window.OEBardIndividualsReady
        ]);
        if (version !== pieVersion || dashboardPanel.hidden) return;
        if (!publications || !window.ExplorerPublicationResults || !window.ExplorerFilters) {
          throw new Error('Publication results are not available.');
        }
        const category = pieSplit.value;
        if (category === 'sexOrGender' && !individuals) {
          throw new Error('Individual data are not available.');
        }
        const individualsById = new Map((individuals || []).map(person => [person.id, person]));
        const entries = window.ExplorerPublicationResults.getEntries();
        const { series, issues } = makePieSeries(entries, publications, individualsById, category);
        const { chartSeries, tableSeries, grouped } = prepareSeries(series, true);
        const total = series.reduce((sum, item) => sum + item.values[0], 0);
        renderPieTable(tableSeries, total);
        pieTable.hidden = false;
        const explanation = category === 'sexOrGender'
          ? ' Each publication has one category based on all linked individuals. Percentages are shares of matching publications.'
          : category === 'format'
            ? ' Each publication has one category based on all linked individuals. Percentages are shares of matching publications.'
            : ' Percentages are shares of category counts, not unique publications; a publication can contribute to more than one category.';
        const groupingExplanation = grouped
          ? ' Rest sums the remaining categories. The table also shows those categories individually; Rest is a subtotal.'
          : '';
        const message = `${entries.length} matching publication${entries.length === 1 ? '' : 's'}. ${total} category count${total === 1 ? '' : 's'}.${explanation}${groupingExplanation}${issueMessage(issues)}`;
        if (total === 0) {
          if (pieChart) pieChart.destroy();
          pieChart = null;
          pieContainer.hidden = true;
          pieStatus.textContent = `No category counts are available to plot. ${message}`;
          pieDirty = false;
          return;
        }
        pieContainer.hidden = false;
        try {
          await loadChartLibrary();
        } catch (error) {
          if (version !== pieVersion || dashboardPanel.hidden) return;
          console.error('Could not load the pie chart:', error);
          pieContainer.hidden = true;
          pieStatus.textContent = `The chart could not be loaded. The data table is available below. ${message}`;
          pieDirty = true;
          return;
        }
        if (version !== pieVersion || dashboardPanel.hidden) return;
        if (pieChart) pieChart.destroy();
        pieChart = new window.Chart(pieCanvas, {
          type: 'pie',
          data: {
            labels: chartSeries.map(item => item.label),
            datasets: [{
              data: chartSeries.map(item => item.total),
              backgroundColor: chartSeries.map((item, index) => item.isRest ? restColor : colors[index]),
              borderColor: '#ffffff',
              borderWidth: 1
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            radius: '75%',
            plugins: {
              legend: pieLegendOptions(total),
              tooltip: {
                callbacks: {
                  label(context) {
                    return `${context.label}: ${context.raw} (${formatPercentage(context.raw, total)})`;
                  }
                }
              }
            }
          }
        });
        pieStatus.textContent = message;
        pieDirty = false;
        pieExportButton.disabled = pieExporting;
      } catch (error) {
        if (version !== pieVersion || dashboardPanel.hidden) return;
        console.error('Could not prepare the breakdown:', error);
        pieContainer.hidden = true;
        pieTable.hidden = true;
        pieStatus.textContent = 'The breakdown could not be loaded. Check the browser console for details.';
        pieDirty = true;
      }
    }

    /* Render a separate 3600 × 1800 PNG on a white background. */
    async function exportTimeline() {
      if (!chart || timelineDirty || exporting) return;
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
        exportButton.disabled = !chart || timelineDirty;
      }
    }

    /* Render the pie chart as a 3600 × 1800 PNG on white. */
    async function exportPie() {
      if (!pieChart || pieDirty || pieExporting) return;
      pieExporting = true;
      pieExportButton.disabled = true;
      pieExportStatus.textContent = 'Preparing PNG…';
      let exportChart = null;
      try {
        const exportCanvas = document.createElement('canvas');
        exportCanvas.width = 1200;
        exportCanvas.height = 600;
        const splitValue = pieSplit.value;
        const source = pieChart.data.datasets[0];
        const total = source.data.reduce((sum, count) => sum + count, 0);
        const whiteBackground = {
          id: 'pieExportWhiteBackground',
          beforeDraw(exportedChart) {
            const context = exportedChart.ctx;
            context.save();
            context.fillStyle = '#ffffff';
            context.fillRect(0, 0, exportedChart.width, exportedChart.height);
            context.restore();
          }
        };
        exportChart = new window.Chart(exportCanvas, {
          type: 'pie',
          data: {
            labels: [...pieChart.data.labels],
            datasets: [{
              data: [...source.data],
              backgroundColor: [...source.backgroundColor],
              borderColor: source.borderColor,
              borderWidth: source.borderWidth
            }]
          },
          plugins: [whiteBackground],
          options: {
            responsive: false,
            animation: false,
            devicePixelRatio: 3,
            events: [],
            radius: '75%',
            plugins: { legend: pieLegendOptions(total) }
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
        link.download = `oe-bard-breakdown-${splitValue}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        pieExportStatus.textContent = 'PNG download started.';
      } catch (error) {
        console.error('Could not export the pie chart:', error);
        pieExportStatus.textContent = 'The PNG could not be exported.';
      } finally {
        if (exportChart) exportChart.destroy();
        pieExporting = false;
        pieExportButton.disabled = !pieChart || pieDirty;
      }
    }

    listButton.addEventListener('click', () => showView('list'));
    mapButton.addEventListener('click', () => showView('map'));
    dashboardButton.addEventListener('click', () => showView('dashboard'));
    interval.addEventListener('change', () => {
      timelineDirty = true;
      if (!dashboardPanel.hidden) renderTimeline();
    });
    split.addEventListener('change', () => {
      timelineDirty = true;
      if (!dashboardPanel.hidden) renderTimeline();
    });
    pieSplit.addEventListener('change', () => {
      pieDirty = true;
      if (!dashboardPanel.hidden) renderPie();
    });
    exportButton.addEventListener('click', exportTimeline);
    pieExportButton.addEventListener('click', exportPie);
    document.addEventListener('publications:results-change', () => {
      timelineDirty = true;
      pieDirty = true;
      if (!dashboardPanel.hidden) {
        renderTimeline();
        renderPie();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialiseDashboard, { once: true });
  } else {
    initialiseDashboard();
  }
})();