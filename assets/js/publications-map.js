/* Display applied publication results on a Leaflet map and apply location filters. */

(() => {
  'use strict';

  function initialisePublicationMap() {
    const button = document.getElementById('show-map-view');
    const panel = document.getElementById('map-panel');
    const container = document.getElementById('publication-map');
    const status = document.getElementById('map-status');
    const categoryControls = panel?.querySelectorAll('input[name="map-category"]');

    if (!button || !panel || !container || !status || !categoryControls?.length) {
      console.error('The publication map is missing one or more elements.');
      return;
    }

    const categories = [
      { field: 'publicationLocation', label: 'Place of publication' },
      { field: 'authorLocation', label: 'Author location' },
      { field: 'affiliationLocation', label: 'Author affiliation' }
    ];
    let map = null;
    let markers = null;
    let placesPromise = null;
    let renderVersion = 0;
    let summaryVersion = 0;

    /* Parse GeoJSON points and reject coordinates outside valid ranges. */
    function coordinatesFor(row) {
      try {
        const geometry = JSON.parse(row['[Located] Geometry'] || '');
        if (geometry.type !== 'Point' || !Array.isArray(geometry.coordinates)) return null;
        const [longitude, latitude] = geometry.coordinates;
        if (typeof latitude !== 'number' || typeof longitude !== 'number' ||
            !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
            latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
          return null;
        }
        return { latitude, longitude };
      } catch {
        return null;
      }
    }

    /* Load locations once; skip names with conflicting or invalid records. */
    function loadPlaces() {
      if (placesPromise) return placesPromise;
      placesPromise = (async () => {
        const response = await fetch('./assets/data/places.csv');
        if (!response.ok) throw new Error(`Could not load places.csv: ${response.status}`);
        const csvText = await response.text();
        const result = Papa.parse(csvText, { header: true, skipEmptyLines: 'greedy' });
        if (result.errors.length) throw new Error(`Places CSV error: ${result.errors[0].message}`);
        if (!result.meta.fields?.includes('Name') ||
            !result.meta.fields.includes('[Located] Geometry')) {
          throw new Error('The places CSV is missing Name or [Located] Geometry.');
        }

        const records = new Map();
        for (const row of result.data) {
          const name = (row.Name || '').trim();
          if (!name) continue;
          const coordinates = coordinatesFor(row);
          const uri = (row['Geonames URI'] || '').trim();
          const previous = records.get(name);
          if (!previous) {
            records.set(name, { name, coordinates, uri, invalid: !coordinates });
            continue;
          }
          const conflict = !coordinates || !previous.coordinates ||
            coordinates.latitude !== previous.coordinates.latitude ||
            coordinates.longitude !== previous.coordinates.longitude ||
            (uri && previous.uri && uri !== previous.uri);
          if (conflict) previous.invalid = true;
          if (!previous.uri && uri) previous.uri = uri;
        }
        return records;
      })().catch(error => {
        placesPromise = null;
        throw error;
      });
      return placesPromise;
    }

    /* Test a location against a drawn shape in the map's projected coordinates. */
    function areaContains(area, place) {
      const vertices = area.getLatLngs()[0];
      if (!vertices || vertices.length < 3) return false;

      const referenceLongitude = vertices.reduce(
        (sum, vertex) => sum + vertex.lng, 0
      ) / vertices.length;

      const longitude = place.coordinates.longitude + 360 * Math.round(
        (referenceLongitude - place.coordinates.longitude) / 360
      );

      const point = map.project(
        [place.coordinates.latitude, longitude],
        0
      );
      const polygon = vertices.map(vertex => map.project(vertex, 0));
      let inside = false;

      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[j];
        const b = polygon[i];

        /* Include locations on the boundary. */
        const cross = (point.x - a.x) * (b.y - a.y) -
          (point.y - a.y) * (b.x - a.x);
        const dot = (point.x - a.x) * (point.x - b.x) +
          (point.y - a.y) * (point.y - b.y);

        if (Math.abs(cross) < 1e-8 && dot <= 1e-8) return true;

        const crosses = (a.y > point.y) !== (b.y > point.y);
        if (crosses) {
          const crossingX = a.x +
            (b.x - a.x) * (point.y - a.y) / (b.y - a.y);
          if (point.x < crossingX) inside = !inside;
        }
      }

      return inside;
    }

    function createMap() {
      if (map) return;
      if (!window.L) throw new Error('Leaflet is not available.');
      map = L.map(container).setView([50.5, 10], 4);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        className: 'publication-basemap',
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
      }).addTo(map);
      markers = L.layerGroup().addTo(map);
      
       /* Allow one rectangle or polygon to be drawn at a time. */
      const drawnAreas = L.featureGroup().addTo(map);
      const areaStatus = document.getElementById('map-area-status');
      const applyAreaButton = document.getElementById('apply-map-area');
      const clearAreaButton = document.getElementById('clear-map-area');
      let currentArea = null;
      let areaApplied = false;

      const drawControl = new L.Control.Draw({
        draw: {
          rectangle: true,
          polygon: {
            allowIntersection: false
          },
          polyline: false,
          circle: false,
          circlemarker: false,
          marker: false
        },
        edit: false
      });

      map.addControl(drawControl);

      function clearDrawing() {
        drawnAreas.clearLayers();
        currentArea = null;
        areaApplied = false;
        applyAreaButton.disabled = true;
        clearAreaButton.disabled = true;
        areaStatus.textContent = 'Use the map drawing tools to select an area.';
      }

      map.on(L.Draw.Event.CREATED, event => {
        drawnAreas.clearLayers();
        drawnAreas.addLayer(event.layer);
        currentArea = event.layer;

        applyAreaButton.disabled = false;
        clearAreaButton.disabled = false;
        areaStatus.textContent = areaApplied
          ? 'New area drawn. The previous area filter remains active until you apply the new area or clear it.'
          : 'Area drawn. Click "Use area as filter" to apply it.';
      });

      applyAreaButton.addEventListener('click', async () => {
        const area = currentArea;
        const fields = selectedCategories().map(category => category.field);

        if (!area) return;

        if (fields.length === 0) {
          areaStatus.textContent = 'Select at least one location category first.';
          return;
        }

        if (typeof window.ExplorerFilters?.setArea !== 'function') {
          areaStatus.textContent = 'The area filter is not available.';
          return;
        }

        areaStatus.textContent = 'Preparing area filter…';

        try {
          const places = await loadPlaces();

          /* The drawing may have changed while the places were loading. */
          if (currentArea !== area) return;

          const names = [];
          for (const place of places.values()) {
            if (!place.invalid && areaContains(area, place)) {
              names.push(place.name);
            }
          }

          areaApplied = true;
          window.ExplorerFilters.setArea(names, fields);
          areaStatus.textContent =
            `Area filter applied using ${names.length} valid location name${names.length === 1 ? '' : 's'}.`;
          scrollToActiveFilters();
        } catch (error) {
          console.error('Could not prepare the area filter:', error);
          areaStatus.textContent = 'The area filter could not be prepared.';
        }
      });

      clearAreaButton.addEventListener('click', () => {
        clearDrawing();
        window.ExplorerFilters?.clearArea();
      });

      /* Remove the outline when its applied filter is removed or replaced. */
      document.addEventListener('filters:change', event => {
        const location = event.detail.location;
        const hasAreaFilter = Array.isArray(location?.names);

        if (areaApplied && !hasAreaFilter) {
          clearDrawing();
        }
      });

      /* Add a button to show the map in fullscreen. */
      const fullscreenControl = L.control({ position: 'topright' });

      fullscreenControl.onAdd = function () {
        const container = L.DomUtil.create(
          'div',
          'leaflet-bar leaflet-control leaflet-control-fullscreen'
        );
        const button = L.DomUtil.create('button', '', container);
        const mapElement = map.getContainer();

        button.type = 'button';
        button.setAttribute('aria-pressed', 'false');

        function updateButton() {
          const isFullscreen = document.fullscreenElement === mapElement;
          button.textContent = isFullscreen ? 'Exit fullscreen' : 'Fullscreen';
          button.setAttribute('aria-pressed', String(isFullscreen));
        }

        if (typeof mapElement.requestFullscreen !== 'function') {
          button.disabled = true;
          button.title = 'Fullscreen is not supported by this browser.';
        }

        L.DomEvent.disableClickPropagation(container);

        L.DomEvent.on(button, 'click', async function () {
          try {
            if (document.fullscreenElement === mapElement) {
              await document.exitFullscreen();
            } else {
              await mapElement.requestFullscreen();
            }
          } catch (error) {
            console.error('Could not toggle map fullscreen:', error);
          }
        });

        document.addEventListener('fullscreenchange', function () {
          updateButton();
          setTimeout(() => map.invalidateSize(), 100);
        });

        updateButton();
        return container;
      };

      fullscreenControl.addTo(map);

    }

    /* Count matching publications with at least one valid mapped location. */
    async function updateResultsSummary() {
      const summary = document.getElementById('results-summary');
      if (!summary || !window.ExplorerPublicationResults) return;

      const version = ++summaryVersion;
      const entries = window.ExplorerPublicationResults.getEntries();

      summary.textContent =
        `Matching publications: ${entries.length} · With a mappable location: …`;

      try {
        const places = await loadPlaces();
        if (version !== summaryVersion) return;

        const mappable = entries.filter(([, rows]) =>
          rows.some(row =>
            categories.some(category => {
              const name = (row[category.field] || '').trim();
              const place = places.get(name);
              return place && !place.invalid;
            })
          )
        ).length;

        summary.textContent =
          `Matching publications: ${entries.length} · With a mappable location: ${mappable}`;
      } catch (error) {
        if (version !== summaryVersion) return;

        console.error('Could not count mappable publications:', error);
        summary.textContent =
          `Matching publications: ${entries.length} · With a mappable location: unavailable`;
      }
    }

/* Show the active filters after applying a map filter. */
async function scrollToActiveFilters() {
  if (document.fullscreenElement === container) {
    try {
      await document.exitFullscreen();
    } catch (error) {
      console.error('Could not exit map fullscreen:', error);
      return;
    }
  }

  const ribbon = document.getElementById('apply-filters');
  if (!ribbon) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  ribbon.scrollIntoView({
    behavior: reduceMotion ? 'auto' : 'smooth',
    block: 'start'
  });
}


    function selectedCategories() {
      const selected = new Set(
        Array.from(categoryControls).filter(control => control.checked).map(control => control.value)
      );
      return categories.filter(category => selected.has(category.field));
    }

    /* Count each publication once per location and once per category. */
    function collectLocations(entries, places, selected) {
      const groups = new Map();
      const mappedPublications = new Set();
      const missing = new Set();
      const invalid = new Set();
      const selectedFields = new Set(selected.map(category => category.field));

      for (const [id, rows] of entries) {
        for (const category of categories) {
          const names = new Set(rows.map(row => (row[category.field] || '').trim()).filter(Boolean));
          for (const name of names) {
            const place = places.get(name);
            if (!place || place.invalid) {
              if (selectedFields.has(category.field)) {
                if (!place) missing.add(name);
                else invalid.add(name);
              }
              continue;
            }
            if (!groups.has(name)) {
              groups.set(name, {
                place,
counts: new Map(categories.map(item => [item.field, new Set()])),
affiliationNames: new Map(),
selectedPublications: new Set()
              });
            }
            const group = groups.get(name);
            group.counts.get(category.field).add(id);

/* Count each publication once for each affiliation name at this location. */
if (category.field === 'affiliationLocation') {
  for (const row of rows) {
    const location = (row.affiliationLocation || '').trim();
    const affiliation = (row.affiliationName || '').trim();

    if (location !== name || !affiliation) continue;

    if (!group.affiliationNames.has(affiliation)) {
      group.affiliationNames.set(affiliation, new Set());
    }

    group.affiliationNames.get(affiliation).add(id);
  }
}

            if (selectedFields.has(category.field)) {
              group.selectedPublications.add(id);
              mappedPublications.add(id);
            }
          }
        }
      }
      return { groups, mappedPublications, missing, invalid };
    }

    /* Build popup content as DOM nodes so CSV text is not treated as HTML. */
    function popupFor(group, selectedFields) {
      const content = document.createElement('div');
      const heading = document.createElement('strong');
      heading.textContent = group.place.name;
      content.appendChild(heading);
      for (const category of categories) {
        const line = document.createElement('div');
        const hidden = selectedFields.has(category.field) ? '' : ' (hidden)';
        const count = group.counts.get(category.field).size;

        line.textContent = category.field === 'affiliationLocation' && count > 0
         ? `${category.label}:${hidden}`
        : `${category.label}: ${count}${hidden}`;
        content.appendChild(line);
        if (category.field === 'affiliationLocation' && group.affiliationNames.size) {
  const list = document.createElement('ul');
  list.className = 'map-affiliations';

  const affiliations = [...group.affiliationNames.entries()]
    .sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]));

  for (const [name, publications] of affiliations) {
    const item = document.createElement('li');
    item.textContent = `${name}: ${publications.size}`;
    list.appendChild(item);
  }

  content.appendChild(list);
}
      }

      const filterButton = document.createElement('button');
      filterButton.type = 'button';
      filterButton.className = 'map-filter-button';
      filterButton.textContent = 'Use location as filter';
      filterButton.addEventListener('click', () => {
        if (typeof window.ExplorerFilters?.setLocation !== 'function') {
          console.error('The location filter is not available.');
          status.textContent = 'The location filter is not available. Check the browser console.';
          return;
        }
        window.ExplorerFilters.setLocation(group.place.name, [...selectedFields]);
        scrollToActiveFilters();
      });
      content.appendChild(filterButton);
      return content;
    }

    async function renderMap() {
      if (panel.hidden) return;
      const version = ++renderVersion;
      status.textContent = 'Loading map locations…';
      try {
        createMap();
        requestAnimationFrame(() => {
          if (!panel.hidden && map) map.invalidateSize();
        });
        const places = await loadPlaces();
        if (version !== renderVersion || panel.hidden) return;
        if (!window.ExplorerPublicationResults) {
          status.textContent = 'Waiting for publication results…';
          return;
        }

        const entries = window.ExplorerPublicationResults.getEntries();
        const selected = selectedCategories();
        const selectedFields = new Set(selected.map(category => category.field));
        const result = collectLocations(entries, places, selected);
        markers.clearLayers();

        const visible = [...result.groups.values()]
          .filter(group => group.selectedPublications.size > 0)
          .sort((a, b) => a.selectedPublications.size - b.selectedPublications.size ||
            a.place.name.localeCompare(b.place.name));

        for (const group of visible) {
        const count = group.selectedPublications.size;

/* Set the marker size and colour category from its publication count. */
        const markerSize = count >= 100 ? 25 : count >= 10 ? 22 : 19;
        const markerClass = count >= 100 ? 'large' : count >= 10 ? 'medium' : 'small';

        const icon = L.divIcon({
        className: `publication-map-icon marker-${markerClass}`,
        html: `<span>${count}</span>`,
        iconSize: [markerSize, markerSize],
        iconAnchor: [markerSize / 2, markerSize / 2]
        });          
          const marker = L.marker(
            [group.place.coordinates.latitude, group.place.coordinates.longitude],
            { icon, zIndexOffset: count * 1000, riseOnHover: false, title: group.place.name }
          ).addTo(markers);
          marker.bindPopup(popupFor(group, selectedFields));
          const element = marker.getElement();
          if (element) {
            element.setAttribute('aria-label', `${group.place.name}: ${count} matching publication${count === 1 ? '' : 's'}`);
          }
        }

        if (!selected.length) {
          status.textContent = 'Select at least one location category to show markers.';
          return;
        }
const hasAuthorLocation = selectedFields.has('authorLocation');
const hasAffiliation = selectedFields.has('affiliationLocation');

let explanation = '';

if (hasAuthorLocation && hasAffiliation) {
  explanation = ' Author locations and affiliations are those mentioned in the colophon or paratext of the publication.';
} else if (hasAuthorLocation) {
  explanation = ' Author locations are those mentioned in the colophon or paratext of the publication.';
} else if (hasAffiliation) {
  explanation = ' Author affiliations are those mentioned in the colophon or paratext of the publication.';
}

status.textContent =
  `${result.mappedPublications.size} matching publication${result.mappedPublications.size === 1 ? '' : 's'} with a mapped location; ` +
  `${visible.length} mapped location${visible.length === 1 ? '' : 's'}.` +
  explanation;
        if (result.missing.size) console.warn('Map location names not found in places.csv:', [...result.missing]);
        if (result.invalid.size) console.warn('Map locations with invalid or conflicting place data:', [...result.invalid]);
      } catch (error) {
        if (version !== renderVersion || panel.hidden) return;
        console.error('Could not load the publication map:', error);
        status.textContent = 'The map could not be loaded. Check the browser console for details.';
      }
    }

    button.addEventListener('click', () => {
      /* Wait until the view-switching handler has shown the panel. */
      setTimeout(renderMap, 0);
    });
    categoryControls.forEach(control => control.addEventListener('change', renderMap));
    document.addEventListener('publications:results-change', () => {
    updateResultsSummary();
    if (!panel.hidden) renderMap();
    });

    updateResultsSummary();
    if (!panel.hidden) renderMap();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialisePublicationMap, { once: true });
  } else {
    initialisePublicationMap();
  }
})();